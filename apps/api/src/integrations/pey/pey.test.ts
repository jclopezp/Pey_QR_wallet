import { expect, it, vi } from 'vitest';
import { LivePeyClient } from './index';
it('E2-1 sends scoped metadata and bank account without generateImage', async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(JSON.stringify({ id: 'pey-id', qrString: 'opaque' }), { status: 201 }),
    );
  const client = new LivePeyClient('https://api.pey.mx', 'test-secret-key', transport);
  expect(
    await client.createQr({
      amount: 0,
      bankAccountId: 'bank',
      metadata: { qrId: 'qr', businessId: 'business' },
    }),
  ).toEqual({ id: 'pey-id', qrString: 'opaque' });
  const [url, init] = transport.mock.calls[0]!;
  expect(String(url)).toBe('https://api.pey.mx/codi/qr');
  expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-secret-key' });
  expect(JSON.parse(String(init?.body))).toEqual({
    amount: 0,
    bankAccountId: 'bank',
    metadata: { qrId: 'qr', businessId: 'business' },
  });
});
it('E2-1 maps upstream errors without leaking payloads or retrying', async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response('test-secret-key', { status: 401 }));
  const client = new LivePeyClient('https://api.pey.mx', 'test-secret-key', transport);
  await expect(client.getBankAccount('bank')).rejects.toThrow('pey_unauthorized');
  expect(transport).toHaveBeenCalledOnce();
  transport.mockReset().mockRejectedValue(new Error('connection test-secret-key'));
  await expect(
    client.createQr({
      amount: 0,
      bankAccountId: 'bank',
      metadata: { qrId: 'qr', businessId: 'business' },
    }),
  ).rejects.toThrow('pey_unavailable');
  expect(transport).toHaveBeenCalledOnce();
});
it('E2-1 rejects malformed responses', async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 200 }));
  await expect(
    new LivePeyClient('https://api.pey.mx', 'key', transport).getBankAccount('id'),
  ).rejects.toThrow('pey_unknown');
});
