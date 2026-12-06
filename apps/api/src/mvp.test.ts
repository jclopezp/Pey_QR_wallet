import { afterEach, describe, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { Webhook } from 'standardwebhooks';
import { eq } from 'drizzle-orm';
import { buildApp } from './app';
import { loadConfig } from './config';
import { openDatabase } from './db';
import { businesses, payments, qrs, sessions, users, webhookEvents } from './db/schema';
import { MockPeyClient } from './integrations/pey';
const config = loadConfig({
  NODE_ENV: 'test',
  PEY_MODE: 'mock',
  ENABLE_DEV_TOOLS: 'true',
  PEY_BASE_URL: 'https://api.pey.mx',
  PEY_API_KEY: 'test-key',
  PEY_WEBHOOK_SECRET: 'test-secret',
  SESSION_SECRET: 'test-session-secret',
  DATABASE_URL: ':memory:',
});
const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});
function setup(overrides: Partial<typeof config> = {}) {
  const store = openDatabase(':memory:');
  const app = buildApp({ config: { ...config, ...overrides }, store });
  cleanup.push(async () => {
    await app.close();
    store.sqlite.close();
  });
  return { app, store };
}
async function client(
  app: ReturnType<typeof buildApp>,
  email = 'owner@example.com',
  ip = '127.0.0.1',
) {
  const csrf = await app.inject({ url: '/auth/csrf' });
  let cookies = csrf.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  const request = async (
    url: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' = 'GET',
    payload?: unknown,
  ) => {
    const response = await app.inject({
      url,
      method,
      remoteAddress: ip,
      headers: {
        cookie: cookies,
        origin: config.APP_ORIGIN,
        'x-csrf-token': csrf.json().token,
        'idempotency-key': randomUUID(),
      },
      payload: payload as Record<string, unknown> | undefined,
    });
    const session = response.cookies.find((c) => c.name === 'session');
    if (session) cookies += `; session=${session.value}`;
    return response;
  };
  const signup = await request('/auth/signup', 'POST', { email, password: 'correct-horse-2026' });
  expect(signup.statusCode).toBe(201);
  return { request, cookies: () => cookies, user: signup.json(), csrf: csrf.json().token };
}
async function ready(app: ReturnType<typeof buildApp>, email?: string, ip?: string) {
  const c = await client(app, email, ip);
  expect(
    (await c.request('/business', 'PUT', { name: 'Test shop', color: '#0b2a5b' })).statusCode,
  ).toBe(200);
  expect(
    (
      await c.request('/bank-account', 'POST', {
        alias: 'Test',
        holderName: 'Test owner',
        holderType: 'person',
        clabe: '032180000118359719',
      })
    ).statusCode,
  ).toBe(200);
  expect((await c.request('/bank-account/refresh', 'POST', {})).statusCode).toBe(200);
  return c;
}
function signed(payload: unknown, id = randomUUID(), time = new Date(), secret = 'test-secret') {
  const raw = JSON.stringify(payload);
  const wh = new Webhook(`whsec_${createHash('sha256').update(secret).digest('base64')}`);
  return {
    method: 'POST' as const,
    url: '/webhooks/pey',
    headers: {
      'content-type': 'application/json',
      'webhook-id': id,
      'webhook-timestamp': String(Math.floor(time.getTime() / 1000)),
      'webhook-signature': wh.sign(id, time, raw),
    },
    payload: raw,
  };
}
describe('MVP flow and isolation', () => {
  it('signs up, onboards, creates both QR types and records signed simulated payments', async () => {
    const { app, store } = setup();
    const c = await ready(app);
    const generic = await c.request('/qrs', 'POST', { type: 'generic' });
    expect(generic.statusCode).toBe(201);
    expect((await c.request('/qrs', 'POST', { type: 'generic' })).json().qr.id).toBe(
      generic.json().qr.id,
    );
    const custom = await c.request('/qrs', 'POST', {
      type: 'custom',
      amount: '0.10',
      concept: 'Coffee',
      expiration: 360,
    });
    expect(custom.statusCode).toBe(201);
    expect(custom.json().qr.amountCents).toBe(10);
    expect(
      (await c.request('/dev/simulate-payment', 'POST', { qrId: custom.json().qr.id })).statusCode,
    ).toBe(200);
    const history = await c.request('/payments');
    expect(history.json().totalCents).toBe(10);
    expect(history.json().payments[0].simulated).toBe(true);
    expect(JSON.stringify(history.json())).not.toContain('raw');
    expect(store.db.select().from(webhookEvents).all()).toHaveLength(1);
    const row = store.db.select().from(users).get()!;
    expect(row.passwordHash).toMatch(/^\$argon2id/);
    expect(JSON.stringify(store.db.select().from(businesses).all())).not.toContain(
      '032180000118359719',
    );
  });
  it('isolates QR reads, writes, wallets, simulated payments and history by session', async () => {
    const { app } = setup();
    const a = await ready(app);
    const b = await ready(app, 'other@example.com', '127.0.0.2');
    const id = (await a.request('/qrs', 'POST', { type: 'generic' })).json().qr.id;
    for (const [url, method, payload] of [
      [`/qrs/${id}`, 'GET', undefined],
      [`/qrs/${id}`, 'PATCH', { active: false }],
      [`/qrs/${id}/wallet`, 'POST', { platform: 'apple' }],
      ['/dev/simulate-payment', 'POST', { qrId: id, amount: '10.00' }],
      [`/payments?qrId=${id}`, 'GET', undefined],
    ] as const)
      expect((await b.request(url, method, payload)).statusCode).toBe(404);
    expect((await b.request('/qrs')).json().qrs).toEqual([]);
    expect((await b.request('/payments')).json().payments).toEqual([]);
    expect(
      (
        await b.request('/business', 'PUT', {
          name: 'Other shop',
          color: '#000000',
          userId: a.user.user.id,
        })
      ).statusCode,
    ).toBe(400);
  });
  it('rejects CSRF and expired sessions and invalidates sessions on logout', async () => {
    const { app, store } = setup();
    const c = await client(app);
    expect(
      (
        await app.inject({
          url: '/business',
          method: 'PUT',
          headers: { cookie: c.cookies() },
          payload: { name: 'x', color: '#000000' },
        })
      ).statusCode,
    ).toBe(403);
    expect((await c.request('/auth/logout', 'POST', {})).statusCode).toBe(200);
    expect((await c.request('/auth/me')).statusCode).toBe(401);
    const d = await client(app, 'next@example.com', '127.0.0.2');
    store.db.update(sessions).set({ expiresAt: 0 }).run();
    expect((await d.request('/auth/me')).statusCode).toBe(401);
    expect((await app.inject({ url: '/events' })).statusCode).toBe(401);
  });
  it('rejects client-controlled generic fields, incomplete profile, pending account and bad custom rules', async () => {
    const { app } = setup();
    const c = await client(app);
    expect((await c.request('/qrs', 'POST', { type: 'generic' })).json().code).toBe(
      'profile_incomplete',
    );
    await c.request('/business', 'PUT', { name: 'Shop', color: '#000000' });
    expect((await c.request('/qrs', 'POST', { type: 'generic' })).json().code).toBe(
      'bank_account_not_active',
    );
    for (const input of [
      { type: 'generic', amount: 2 },
      { type: 'generic', businessId: 'other' },
      { type: 'custom', amount: '10.999', concept: 'X' },
      { type: 'custom', amount: '10', concept: '' },
      { type: 'custom', amount: '10', concept: 'X', expiration: 359 },
    ])
      expect((await c.request('/qrs', 'POST', input)).statusCode).toBe(400);
  });
  it('enforces database QR rules and preserves payment history when hiding a QR', async () => {
    const { app, store } = setup();
    const c = await ready(app);
    const qr = (await c.request('/qrs', 'POST', { type: 'generic' })).json().qr;
    await c.request('/dev/simulate-payment', 'POST', { qrId: qr.id, amount: '0.20' });
    await c.request(`/qrs/${qr.id}`, 'PATCH', { active: false });
    expect((await c.request('/payments')).json().totalCents).toBe(20);
    expect(() =>
      store.db
        .update(qrs)
        .set({ type: 'custom', amountCents: 100, concept: null })
        .where(eq(qrs.id, qr.id))
        .run(),
    ).toThrow();
    expect(() =>
      store.db
        .update(qrs)
        .set({ type: 'custom', amountCents: 1.5, concept: 'Test' })
        .where(eq(qrs.id, qr.id))
        .run(),
    ).toThrow();
    expect(() =>
      store.db.update(qrs).set({ amountCents: 500 }).where(eq(qrs.id, qr.id)).run(),
    ).toThrow();
  });
  it('does not expose simulation tools in production', async () => {
    const { app } = setup({ NODE_ENV: 'production' });
    const c = await ready(app);
    expect(
      (await c.request('/dev/simulate-payment', 'POST', { qrId: 'anything' })).statusCode,
    ).toBe(404);
    expect((await c.request('/config')).json().devTools).toBe(false);
  });
  it('persists a mock wallet selection without creating a real pass', async () => {
    const { app } = setup();
    const c = await ready(app);
    const id = (await c.request('/qrs', 'POST', { type: 'generic' })).json().qr.id;
    const pass = await c.request(`/qrs/${id}/wallet`, 'POST', { platform: 'apple' });
    expect(pass.json().provider).toBe('mock');
    expect((await c.request(`/qrs/${id}`)).json().qr.walletStatus).toBe('apple');
  });
});
describe('webhooks', () => {
  it('verifies raw signature, rejects tampering and stale timestamps, and dedupes both event and transaction', async () => {
    const { app, store } = setup();
    const c = await ready(app);
    await c.request('/qrs', 'POST', { type: 'generic' });
    const qr = store.db.select().from(qrs).get()!;
    const payload = {
      type: 'codi.qr.payment_received',
      codiQrId: qr.peyQrId,
      transactionId: 'tx-1',
      amount: 0.1,
      datePaid: Math.floor(Date.now() / 1000),
      metadata: { externalMetadata: { qrId: 'someone-else' }, businessId: 'another-business' },
    };
    const event = signed(payload);
    expect(
      (await app.inject({ ...event, payload: JSON.stringify({ ...payload, amount: 100 }) }))
        .statusCode,
    ).toBe(401);
    expect(
      (await app.inject(signed(payload, randomUUID(), new Date(Date.now() - 600000)))).statusCode,
    ).toBe(401);
    expect((await app.inject(signed(payload, randomUUID(), new Date(), 'wrong'))).statusCode).toBe(
      401,
    );
    expect(store.db.select().from(payments).all()).toHaveLength(0);
    expect((await app.inject(event)).statusCode).toBe(200);
    expect((await app.inject(event)).statusCode).toBe(200);
    expect((await app.inject(signed(payload))).statusCode).toBe(200);
    expect(store.db.select().from(payments).all()).toHaveLength(1);
    expect((await c.request('/payments')).json().totalCents).toBe(10);
  });
  it('ignores unknown QR/events and records late payments on inactive QRs', async () => {
    const { app, store } = setup();
    const c = await ready(app);
    const id = (await c.request('/qrs', 'POST', { type: 'generic' })).json().qr.id;
    await c.request(`/qrs/${id}`, 'PATCH', { active: false });
    const qr = store.db.select().from(qrs).get()!;
    expect((await app.inject(signed({ type: 'unknown.event' }))).statusCode).toBe(200);
    const data = {
      type: 'codi.qr.payment_received',
      codiQrId: 'unknown',
      transactionId: 'late',
      amount: 1,
      datePaid: Math.floor(Date.now() / 1000),
    };
    expect((await app.inject(signed(data))).statusCode).toBe(200);
    expect(store.db.select().from(payments).all()).toHaveLength(0);
    await app.inject(signed({ ...data, codiQrId: qr.peyQrId }));
    expect(store.db.select().from(payments).all()).toHaveLength(1);
  });
  it('rolls back the event marker and payment together on persistence failure', async () => {
    const { app, store } = setup();
    const c = await ready(app);
    await c.request('/qrs', 'POST', { type: 'generic' });
    const qr = store.db.select().from(qrs).get()!;
    store.sqlite.exec(
      "CREATE TRIGGER fail_payment BEFORE INSERT ON payments BEGIN SELECT RAISE(ABORT, 'test failure'); END",
    );
    const response = await app.inject(
      signed({
        type: 'codi.qr.payment_received',
        codiQrId: qr.peyQrId,
        transactionId: 'fail',
        amount: 1,
        datePaid: Math.floor(Date.now() / 1000),
      }),
    );
    expect(response.statusCode).toBe(500);
    expect(store.db.select().from(payments).all()).toHaveLength(0);
    expect(store.db.select().from(webhookEvents).all()).toHaveLength(0);
  });
});
it('does not keep a QR when Pey fails', async () => {
  const store = openDatabase(':memory:');
  class Failing extends MockPeyClient {
    override async createQr(): Promise<never> {
      throw new Error('sensitive upstream details');
    }
  }
  const app = buildApp({ config, store, pey: new Failing() });
  cleanup.push(async () => {
    await app.close();
    store.sqlite.close();
  });
  const c = await ready(app);
  const response = await c.request('/qrs', 'POST', { type: 'generic' });
  expect(response.statusCode).toBe(500);
  expect(response.body).not.toContain('sensitive');
  expect(store.db.select().from(qrs).all()).toHaveLength(0);
});

describe('authentication and bank updates', () => {
  it('uses generic login errors, rate limits attempts, and preserves CSRF across tabs', async () => {
    const { app } = setup();
    const c = await client(app);
    const next = await app.inject({ url: '/auth/csrf', headers: { cookie: c.cookies() } });
    expect(next.json().token).toBe(c.csrf);
    const wrong = await c.request('/auth/login', 'POST', {
      email: 'owner@example.com',
      password: 'wrong-password',
    });
    const missing = await c.request('/auth/login', 'POST', {
      email: 'nobody@example.com',
      password: 'wrong-password',
    });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toEqual(missing.json());
    const valid = await c.request('/auth/login', 'POST', {
      email: 'owner@example.com',
      password: 'correct-horse-2026',
    });
    expect(valid.statusCode).toBe(200);
    expect(valid.headers['set-cookie']).toContain('HttpOnly');
    await c.request('/auth/login', 'POST', {
      email: 'nobody@example.com',
      password: 'wrong-password',
    });
    expect(
      (
        await c.request('/auth/login', 'POST', {
          email: 'nobody@example.com',
          password: 'wrong-password',
        })
      ).statusCode,
    ).toBe(429);
  });
  it('processes the documented bank.account.updated event', async () => {
    const { app, store } = setup();
    const c = await client(app);
    await c.request('/business', 'PUT', { name: 'Shop', color: '#000000' });
    await c.request('/bank-account', 'POST', {
      alias: 'Test',
      holderName: 'Test owner',
      holderType: 'person',
      clabe: '032180000118359719',
    });
    const bank = store.db.select().from(businesses).get()!;
    expect(bank.bankAccountStatus).toBe('pending');
    const response = await app.inject(
      signed({
        type: 'bank.account.updated',
        bankAccountId: bank.peyBankAccountId,
        codiStatus: 'ACTIVE',
        clabe: '032180000118359719',
      }),
    );
    expect(response.statusCode).toBe(200);
    expect((await c.request('/business')).json().business.bankAccountStatus).toBe('active');
  });
  it('rejects bad logos and invalid CLABE without changing the profile', async () => {
    const { app } = setup();
    const c = await client(app);
    expect(
      (
        await c.request('/business', 'PUT', {
          name: 'Shop',
          color: '#000000',
          logo: 'data:image/png;base64,ZmFrZQ==',
        })
      ).json().code,
    ).toBe('invalid_logo');
    expect((await c.request('/business')).json().business.name).toBeNull();
    expect(
      (
        await c.request('/bank-account', 'POST', {
          alias: 'Test',
          holderName: 'Test',
          holderType: 'person',
          clabe: '032180000118359710',
        })
      ).statusCode,
    ).toBe(400);
  });
  it('enforces foreign keys on a migrated database', () => {
    const store = openDatabase(':memory:');
    expect(store.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(() =>
      store.db.insert(businesses).values({ id: randomUUID(), userId: 'missing' }).run(),
    ).toThrow();
    store.sqlite.close();
  });
});
