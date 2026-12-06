import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { buildApp } from './app';
import { loadConfig } from './config';
it('E3-3: streams only to the owner and logout closes that session stream', async () => {
  const app = buildApp({
    config: loadConfig({
      NODE_ENV: 'test',
      PEY_MODE: 'mock',
      ENABLE_DEV_TOOLS: 'true',
      PEY_BASE_URL: 'https://api.pey.mx',
      PEY_API_KEY: 'test',
      PEY_WEBHOOK_SECRET: 'test',
      SESSION_SECRET: 'test',
      DATABASE_URL: ':memory:',
    }),
  });
  const controllers: AbortController[] = [];
  const readers: Promise<void>[] = [];
  try {
    const base = await app.listen({ host: '127.0.0.1', port: 0 });
    async function client(email: string, ip: string) {
      const csrf = await app.inject({ url: '/auth/csrf' });
      let cookies = csrf.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
      const request = async (
        url: string,
        method: 'POST' | 'PUT',
        payload: Record<string, unknown>,
      ) => {
        const response = await app.inject({
          url,
          method,
          remoteAddress: ip,
          headers: {
            cookie: cookies,
            origin: 'http://localhost:5173',
            'x-csrf-token': csrf.json().token,
            'idempotency-key': randomUUID(),
          },
          payload,
        });
        const session = response.cookies.find((c) => c.name === 'session');
        if (session) cookies += `; session=${session.value}`;
        return response;
      };
      expect(
        (await request('/auth/signup', 'POST', { email, password: 'test-password-123' }))
          .statusCode,
      ).toBe(201);
      return { request, cookie: () => cookies };
    }
    const a = await client('sse-a@example.com', '127.0.0.1'),
      b = await client('sse-b@example.com', '127.0.0.2');
    await a.request('/business', 'PUT', { name: 'SSE shop', color: '#000000' });
    await a.request('/bank-account', 'POST', {
      alias: 'Test',
      holderName: 'Test',
      holderType: 'person',
      clabe: '032180000118359719',
    });
    await a.request('/bank-account/refresh', 'POST', {});
    const qr = (await a.request('/qrs', 'POST', { type: 'generic' })).json().qr;
    const captures: { text: string; ended: boolean }[] = [];
    for (const owner of [a, b]) {
      const controller = new AbortController();
      controllers.push(controller);
      const response = await fetch(`${base}/events`, {
        headers: { cookie: owner.cookie() },
        signal: controller.signal,
      });
      expect(response.headers.get('content-type')).toBe('text/event-stream');
      const capture = { text: '', ended: false };
      captures.push(capture);
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      readers.push(
        (async () => {
          try {
            for (;;) {
              const chunk = await reader.read();
              if (chunk.done) break;
              capture.text += decoder.decode(chunk.value);
            }
          } catch {
            /* Abort ends the test stream. */
          } finally {
            capture.ended = true;
          }
        })(),
      );
    }
    expect(
      (await a.request('/dev/simulate-payment', 'POST', { qrId: qr.id, amount: '12.50' }))
        .statusCode,
    ).toBe(200);
    await vi.waitFor(() => expect(captures[0]!.text).toContain('payment.received'));
    expect(captures[0]!.text).toContain('1250');
    expect(captures[1]!.text).not.toContain('payment.received');
    expect(captures[0]!.text).not.toContain('raw');
    expect((await a.request('/auth/logout', 'POST', {})).statusCode).toBe(200);
    await vi.waitFor(() => expect(captures[0]!.ended).toBe(true));
    expect(captures[1]!.ended).toBe(false);
  } finally {
    controllers.forEach((c) => c.abort());
    await Promise.all(readers);
    await app.close();
  }
}, 10000);
