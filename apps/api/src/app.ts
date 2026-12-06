import Fastify, { type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import { hash, verify, argon2id } from 'argon2';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { and, desc, eq, gt, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import { Webhook } from 'standardwebhooks';
import {
  AuthInput,
  BankInput,
  CreateQrInput,
  ProfileInput,
  MoneyInput,
  parseMxn,
  type Business,
  type Qr,
  type SessionResponse,
} from '@buzzqr/shared';
import { openDatabase, type Store } from './db';
import { users, sessions, businesses, qrs, payments, settings } from './db/schema';
import type { Config } from './config';
import {
  ApiError,
  MockPeyClient,
  LivePeyClient,
  bankStatus,
  type PeyClient,
} from './integrations/pey';
import { MockWalletProvider } from './wallet';
import { processWebhook, type SavedEvent } from './webhooks/process';

export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["webhook-signature"]',
  'res.headers["set-cookie"]',
];
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const defaults: Config = {
  NODE_ENV: 'test',
  PORT: 3001,
  DATABASE_URL: ':memory:',
  PEY_BASE_URL: 'https://api.pey.mx',
  PEY_API_KEY: 'test',
  PEY_WEBHOOK_SECRET: 'test',
  SESSION_SECRET: 'test-only-session-secret',
  PEY_MODE: 'mock',
  ENABLE_DEV_TOOLS: false,
  APP_ORIGIN: 'http://localhost:5173',
};
export function buildApp(
  options: { logger?: boolean; config?: Config; store?: Store; pey?: PeyClient } = {},
) {
  const config = options.config ?? defaults;
  const store = options.store ?? openDatabase(config.DATABASE_URL);
  const { db } = store;
  const app = Fastify({
    bodyLimit: 1500000,
    logger: options.logger ? { redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' } } : false,
  });
  const mode = db.select().from(settings).where(eq(settings.key, 'pey_mode')).get();
  if (mode && mode.value !== config.PEY_MODE)
    throw new Error('Use a separate DATABASE_URL when switching PEY_MODE');
  db.insert(settings)
    .values({ key: 'pey_mode', value: config.PEY_MODE })
    .onConflictDoNothing()
    .run();
  const pey =
    options.pey ??
    (config.PEY_MODE === 'mock'
      ? new MockPeyClient()
      : new LivePeyClient(config.PEY_BASE_URL, config.PEY_API_KEY));
  const devTools =
    config.NODE_ENV !== 'production' && config.ENABLE_DEV_TOOLS && config.PEY_MODE === 'mock';
  const webhookSecret =
    config.PEY_MODE === 'mock'
      ? `whsec_${createHash('sha256').update(config.PEY_WEBHOOK_SECRET).digest('base64')}`
      : config.PEY_WEBHOOK_SECRET;
  const webhook = new Webhook(webhookSecret);
  const bus = new EventEmitter();
  bus.setMaxListeners(0);
  const wallet = new MockWalletProvider();
  const locks = new Set<string>();
  async function exclusive<T>(key: string, action: () => Promise<T>) {
    if (locks.has(key)) throw new ApiError('request_in_progress', 409);
    locks.add(key);
    try {
      return await action();
    } finally {
      locks.delete(key);
    }
  }
  const limits = new Map<string, { count: number; until: number }>();
  function limit(key: string) {
    const now = Date.now();
    for (const [k, v] of limits) if (v.until <= now) limits.delete(k);
    const entry = limits.get(key) ?? { count: 0, until: now + 60000 };
    entry.count++;
    limits.set(key, entry);
    if (entry.count > 5) throw new ApiError('rate_limited', 429);
  }
  const publicBusiness = (b: typeof businesses.$inferSelect): Business => ({
    id: b.id,
    name: b.name,
    color: b.color,
    logoUrl: b.logoUrl,
    bankAlias: b.bankAlias,
    clabeLast4: b.clabeLast4,
    bankAccountStatus: b.bankAccountStatus,
  });
  const publicQr = (q: typeof qrs.$inferSelect): Qr => ({
    id: q.id,
    type: q.type,
    amountCents: q.amountCents,
    concept: q.concept,
    qrString: q.qrString,
    expiresAt: q.expiresAt,
    walletStatus: q.walletStatus,
    active: q.active,
    createdAt: q.createdAt,
  });
  function auth(req: FastifyRequest) {
    const token = req.cookies.session;
    if (!token) throw new ApiError('unauthenticated', 401);
    const row = db
      .select({ session: sessions, user: users, business: businesses })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .innerJoin(businesses, eq(businesses.userId, users.id))
      .where(and(eq(sessions.id, digest(token)), gt(sessions.expiresAt, Date.now())))
      .get();
    if (!row) throw new ApiError('unauthenticated', 401);
    return row;
  }
  function ownQr(req: FastifyRequest, id: string) {
    const { business } = auth(req);
    const qr = db
      .select()
      .from(qrs)
      .where(and(eq(qrs.id, id), eq(qrs.businessId, business.id)))
      .get();
    if (!qr) throw new ApiError('not_found', 404);
    return qr;
  }
  function emit(event: SavedEvent) {
    bus.emit(event.businessId, event);
  }
  const dummyHash = hash('dummy-account-password', { type: argon2id });
  app.register(cookie, { secret: config.SESSION_SECRET });
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof ApiError) return reply.code(error.status).send({ code: error.code });
    if (error instanceof z.ZodError)
      return reply.code(400).send({
        code: 'validation_error',
        fields: [...new Set(error.issues.map((i) => String(i.path[0] ?? '')))],
      });
    if (error instanceof Error && 'statusCode' in error && error.statusCode === 413)
      return reply.code(413).send({ code: 'invalid_logo' });
    // Never log exception messages: upstream or SQLite errors may contain sensitive values.
    req.log.error({ code: 'internal_error' }, 'Request failed');
    return reply.code(500).send({ code: 'internal_error' });
  });
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    const path = req.url.split('?')[0];
    if (path === '/webhooks/pey' || req.method === 'GET' || req.method === 'HEAD') return;
    const origin = req.headers.origin;
    if (origin !== config.APP_ORIGIN) throw new ApiError('csrf_invalid', 403);
    const signed = req.cookies.csrf;
    const unsigned = signed ? req.unsignCookie(signed) : undefined;
    const token = req.headers['x-csrf-token'];
    if (
      !unsigned?.valid ||
      !unsigned.value ||
      typeof token !== 'string' ||
      !safeEqual(token, unsigned.value)
    )
      throw new ApiError('csrf_invalid', 403);
  });
  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/auth/csrf', async (req, reply) => {
    const existing = req.cookies.csrf ? req.unsignCookie(req.cookies.csrf) : undefined;
    const token =
      existing?.valid && existing.value ? existing.value : randomBytes(32).toString('hex');
    reply.setCookie('csrf', token, {
      signed: true,
      httpOnly: true,
      sameSite: 'strict',
      secure: config.NODE_ENV === 'production',
      path: '/',
    });
    return { token };
  });
  function sessionPayload(row: ReturnType<typeof auth>): SessionResponse {
    return {
      user: { id: row.user.id, email: row.user.email },
      business: publicBusiness(row.business),
    };
  }
  app.get('/auth/me', async (req) => sessionPayload(auth(req)));
  app.get('/config', async (req) => {
    auth(req);
    return { mode: config.PEY_MODE, devTools };
  });
  for (const kind of ['signup', 'login'] as const)
    app.post(`/auth/${kind}`, async (req, reply) => {
      limit(`ip:${req.ip}`);
      const input = AuthInput.parse(req.body);
      limit(`email:${input.email}`);
      let user = db.select().from(users).where(eq(users.email, input.email)).get();
      const token = randomBytes(32).toString('hex');
      const now = Date.now();
      if (kind === 'signup') {
        if (user) throw new ApiError('email_taken', 409);
        const passwordHash = await hash(input.password, { type: argon2id });
        const newUser = { id: randomUUID(), email: input.email, passwordHash, createdAt: now };
        try {
          db.transaction((tx) => {
            tx.insert(users).values(newUser).run();
            tx.insert(businesses).values({ id: randomUUID(), userId: newUser.id }).run();
          });
        } catch (error) {
          if (db.select().from(users).where(eq(users.email, input.email)).get())
            throw new ApiError('email_taken', 409);
          throw error;
        }
        user = newUser;
      } else {
        const matches = await verify(user?.passwordHash ?? (await dummyHash), input.password);
        if (!user || !matches) throw new ApiError('invalid_credentials', 401);
      }
      db.delete(sessions).where(lte(sessions.expiresAt, now)).run();
      if (req.cookies.session)
        db.delete(sessions)
          .where(eq(sessions.id, digest(req.cookies.session)))
          .run();
      db.insert(sessions)
        .values({
          id: digest(token),
          userId: user.id,
          createdAt: now,
          expiresAt: now + 7 * 86400000,
        })
        .run();
      reply.setCookie('session', token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.NODE_ENV === 'production',
        path: '/',
        maxAge: 7 * 86400,
      });
      const business = db.select().from(businesses).where(eq(businesses.userId, user.id)).get()!;
      return reply
        .code(kind === 'signup' ? 201 : 200)
        .send({ user: { id: user.id, email: user.email }, business: publicBusiness(business) });
    });
  app.post('/auth/logout', async (req, reply) => {
    const { session } = auth(req);
    db.delete(sessions).where(eq(sessions.id, session.id)).run();
    bus.emit(`logout:${session.id}`);
    reply.clearCookie('session', { path: '/' });
    return { ok: true };
  });
  app.get('/business', async (req) => ({ business: publicBusiness(auth(req).business) }));
  app.put('/business', async (req) => {
    const { business } = auth(req);
    const input = ProfileInput.parse(req.body);
    if (input.logo) {
      const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.logo);
      if (!match) throw new ApiError('invalid_logo');
      const bytes = Buffer.from(match[2]!, 'base64');
      const valid =
        match[1] === 'png'
          ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          : match[1] === 'jpeg'
            ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
            : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
      if (bytes.length > 1048576 || !valid) throw new ApiError('invalid_logo');
    }
    const updated = db
      .update(businesses)
      .set({
        name: input.name,
        color: input.color,
        logoUrl: input.logo === undefined ? business.logoUrl : input.logo,
      })
      .where(eq(businesses.id, business.id))
      .returning()
      .get()!;
    return { business: publicBusiness(updated) };
  });
  app.post('/bank-account', async (req) => {
    const { business } = auth(req);
    const input = BankInput.parse(req.body);
    return exclusive(`bank:${business.id}`, async () => {
      const current = db.select().from(businesses).where(eq(businesses.id, business.id)).get()!;
      if (!current.name) throw new ApiError('profile_incomplete', 409);
      if (current.peyBankAccountId) throw new ApiError('bank_already_registered', 409);
      const result = await pey.createBankAccount(input);
      const updated = db
        .update(businesses)
        .set({
          peyBankAccountId: result.id,
          bankAlias: input.alias,
          bankHolderName: input.holderName,
          bankHolderType: input.holderType,
          clabeLast4: input.clabe.slice(-4),
          bankAccountStatus: bankStatus(result.codiStatus),
          bankAccountStatusUpdatedAt: Date.now(),
        })
        .where(eq(businesses.id, business.id))
        .returning()
        .get()!;
      return { business: publicBusiness(updated) };
    });
  });
  app.get('/bank-account', async (req) => ({ business: publicBusiness(auth(req).business) }));
  app.post('/bank-account/refresh', async (req) => {
    const { business } = auth(req);
    if (!business.peyBankAccountId) throw new ApiError('bank_account_not_active', 409);
    const result = await pey.getBankAccount(business.peyBankAccountId);
    const status = bankStatus(result.codiStatus);
    const current = db.select().from(businesses).where(eq(businesses.id, business.id)).get()!;
    const updated = db
      .update(businesses)
      .set({
        bankAccountStatus:
          current.bankAccountStatus === 'active' && status === 'pending' ? 'active' : status,
        bankAccountStatusUpdatedAt: Date.now(),
      })
      .where(eq(businesses.id, business.id))
      .returning()
      .get()!;
    emit({
      businessId: business.id,
      name: 'bank.updated',
      data: { status: updated.bankAccountStatus },
    });
    return { business: publicBusiness(updated) };
  });
  app.get('/qrs', async (req) => {
    const { business } = auth(req);
    return {
      qrs: db
        .select()
        .from(qrs)
        .where(eq(qrs.businessId, business.id))
        .orderBy(desc(qrs.createdAt))
        .all()
        .map(publicQr),
    };
  });
  app.get('/qrs/:id', async (req) => ({
    qr: publicQr(ownQr(req, z.object({ id: z.string() }).parse(req.params).id)),
  }));
  app.post('/qrs', async (req, reply) => {
    const { business } = auth(req);
    const input = CreateQrInput.parse(req.body);
    const requestKey = z.string().uuid().parse(req.headers['idempotency-key']);
    return exclusive(`qr:${business.id}`, async () => {
      const current = db.select().from(businesses).where(eq(businesses.id, business.id)).get()!;
      if (!current.name) throw new ApiError('profile_incomplete', 409);
      if (current.bankAccountStatus !== 'active' || !current.peyBankAccountId)
        throw new ApiError('bank_account_not_active', 409);
      const existing = db
        .select()
        .from(qrs)
        .where(
          and(eq(qrs.businessId, business.id), eq(qrs.requestKey, `${business.id}:${requestKey}`)),
        )
        .get();
      if (existing) return { qr: publicQr(existing) };
      if (input.type === 'generic') {
        const generic = db
          .select()
          .from(qrs)
          .where(
            and(eq(qrs.businessId, business.id), eq(qrs.type, 'generic'), eq(qrs.active, true)),
          )
          .get();
        if (generic) return { qr: publicQr(generic) };
      }
      const id = randomUUID();
      const cents = input.type === 'custom' ? parseMxn(input.amount) : 0;
      const result = await pey.createQr({
        amount: cents / 100,
        bankAccountId: current.peyBankAccountId,
        metadata: { qrId: id, businessId: business.id },
        ...(input.type === 'custom'
          ? { concept: input.concept, expiration: input.expiration }
          : {}),
      });
      const qr = db
        .insert(qrs)
        .values({
          id,
          businessId: business.id,
          type: input.type,
          amountCents: cents,
          concept: input.type === 'custom' ? input.concept : null,
          peyQrId: result.id,
          qrString: result.qrString,
          expiresAt:
            input.type === 'custom' && input.expiration
              ? Date.now() + input.expiration * 1000
              : null,
          createdAt: Date.now(),
          requestKey: `${business.id}:${requestKey}`,
        })
        .returning()
        .get()!;
      return reply.code(201).send({ qr: publicQr(qr) });
    });
  });
  app.patch('/qrs/:id', async (req) => {
    const qr = ownQr(req, z.object({ id: z.string() }).parse(req.params).id);
    const input = z
      .object({ active: z.literal(false) })
      .strict()
      .parse(req.body);
    const updated = db
      .update(qrs)
      .set(input)
      .where(and(eq(qrs.id, qr.id), eq(qrs.businessId, qr.businessId)))
      .returning()
      .get()!;
    return { qr: publicQr(updated) };
  });
  app.post('/qrs/:id/wallet', async (req) => {
    const { business } = auth(req);
    const qr = ownQr(req, z.object({ id: z.string() }).parse(req.params).id);
    const { platform } = z
      .object({ platform: z.enum(['apple', 'google']) })
      .strict()
      .parse(req.body);
    db.update(qrs)
      .set({ walletStatus: platform })
      .where(and(eq(qrs.id, qr.id), eq(qrs.businessId, business.id)))
      .run();
    return wallet.createPass({ ...publicQr(qr), walletStatus: platform }, business.name!, platform);
  });
  app.get('/payments', async (req) => {
    const { business } = auth(req);
    const query = z
      .object({
        qrId: z.string().optional(),
        from: z.coerce.number().int().optional(),
        to: z.coerce.number().int().optional(),
      })
      .parse(req.query);
    if (query.qrId) ownQr(req, query.qrId);
    const rows = db
      .select({
        id: payments.id,
        qrId: payments.qrId,
        amountCents: payments.amountCents,
        concept: payments.concept,
        datePaid: payments.datePaid,
        simulated: payments.simulated,
      })
      .from(payments)
      .innerJoin(qrs, eq(qrs.id, payments.qrId))
      .where(
        and(
          eq(qrs.businessId, business.id),
          query.qrId ? eq(qrs.id, query.qrId) : undefined,
          query.from !== undefined ? gte(payments.datePaid, query.from) : undefined,
          query.to !== undefined ? lte(payments.datePaid, query.to) : undefined,
        ),
      )
      .orderBy(desc(payments.datePaid))
      .all();
    return { payments: rows, totalCents: rows.reduce((sum, p) => sum + p.amountCents, 0) };
  });
  const streams = new Set<() => void>();
  app.get('/events', async (req, reply) => {
    const { business, session } = auth(req);
    if (bus.listenerCount(business.id) >= 5) throw new ApiError('rate_limited', 429);
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write('retry: 3000\n\n');
    const valid = () =>
      !!db
        .select({ id: sessions.id })
        .from(sessions)
        .where(and(eq(sessions.id, session.id), gt(sessions.expiresAt, Date.now())))
        .get();
    const listener = (event: SavedEvent) => {
      if (!valid()) return close();
      reply.raw.write(`event: ${event.name}\ndata: ${JSON.stringify(event.data)}\n\n`);
    };
    const heartbeat = setInterval(() => {
      if (!valid()) return close();
      reply.raw.write(': heartbeat\n\n');
    }, 20000);
    const close = () => {
      clearInterval(heartbeat);
      bus.off(business.id, listener);
      bus.off(`logout:${session.id}`, close);
      streams.delete(close);
      reply.raw.end();
    };
    bus.on(business.id, listener);
    bus.on(`logout:${session.id}`, close);
    streams.add(close);
    req.raw.on('close', close);
  });
  app.register(async (routes) => {
    routes.removeContentTypeParser('application/json');
    routes.addContentTypeParser(
      'application/json',
      { parseAs: 'string', bodyLimit: 1048576 },
      (_req, body, done) => done(null, body),
    );
    routes.post('/webhooks/pey', async (req, reply) => {
      const raw = typeof req.body === 'string' ? req.body : '';
      try {
        webhook.verify(raw, req.headers as Record<string, string>);
      } catch {
        return reply.code(401).send({ code: 'invalid_signature' });
      }
      const id = String(req.headers['webhook-id']);
      let event: SavedEvent | undefined;
      try {
        event = processWebhook(store, id, raw, config.PEY_MODE === 'mock');
      } catch (error) {
        if (error instanceof z.ZodError || error instanceof SyntaxError)
          return reply.code(400).send({ code: 'invalid_payload' });
        throw error;
      }
      if (event) emit(event);
      return { ok: true };
    });
  });
  app.post('/dev/simulate-payment', async (req, reply) => {
    if (!devTools) return reply.code(404).send({ code: 'not_found' });
    const input = z
      .object({ qrId: z.string(), amount: MoneyInput.optional() })
      .strict()
      .parse(req.body);
    const qr = ownQr(req, input.qrId);
    const amount = qr.type === 'custom' ? qr.amountCents : parseMxn(input.amount ?? '');
    const id = randomUUID(),
      time = new Date();
    const raw = JSON.stringify({
      type: 'codi.qr.payment_received',
      codiQrId: qr.peyQrId,
      transactionId: `simulation-${randomUUID()}`,
      amount: amount / 100,
      concept: qr.concept ?? undefined,
      datePaid: Math.floor(time.getTime() / 1000),
    });
    const response = await app.inject({
      method: 'POST',
      url: '/webhooks/pey',
      headers: {
        'content-type': 'application/json',
        'webhook-id': id,
        'webhook-timestamp': String(Math.floor(time.getTime() / 1000)),
        'webhook-signature': webhook.sign(id, time, raw),
      },
      payload: raw,
    });
    if (response.statusCode !== 200) throw new ApiError('simulation_failed', 500);
    return { ok: true };
  });
  app.addHook('preClose', async () => {
    for (const close of streams) close();
  });
  app.addHook('onClose', async () => {
    bus.removeAllListeners();
    if (!options.store) store.sqlite.close();
  });
  return app;
}
