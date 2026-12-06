import { describe, expect, it } from 'vitest';
import { parseMxn, validClabe, CreateQrInput, qrStatus } from './contracts';
describe('money and QR rules', () => {
  it.each(['0', '-5', '10.999', 'abc', '1e2', 'Infinity', '0.00'])(
    'rejects invalid amount %s',
    (value) => expect(() => parseMxn(value)).toThrow(),
  );
  it('adds integer cents without float drift', () =>
    expect(parseMxn('0.10') + parseMxn('0.20')).toBe(30));
  it('validates CLABE length and checksum', () => {
    expect(validClabe('032180000118359719')).toBe(true);
    expect(validClabe('032180000118359710')).toBe(false);
    expect(validClabe('123')).toBe(false);
  });
  it('enforces concept and expiration', () => {
    expect(
      CreateQrInput.safeParse({ type: 'custom', amount: '150', concept: 'X', expiration: 360 })
        .success,
    ).toBe(true);
    expect(
      CreateQrInput.safeParse({ type: 'custom', amount: '150', concept: 'X', expiration: 359 })
        .success,
    ).toBe(false);
    expect(
      CreateQrInput.safeParse({ type: 'custom', amount: '150', concept: 'X'.repeat(41) }).success,
    ).toBe(false);
  });
  it('derives expiration and hidden state', () => {
    expect(qrStatus({ active: true, expiresAt: 10 }, 11)).toBe('expired');
    expect(qrStatus({ active: false, expiresAt: null })).toBe('inactive');
  });
});
