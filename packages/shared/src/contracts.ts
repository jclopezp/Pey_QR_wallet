import { z } from 'zod';

export function parseMxn(value: string): number {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) throw new Error('invalid_amount');
  const [whole = '0', fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error('invalid_amount');
  return cents;
}
export function formatMxn(cents: number, locale = 'es-MX') {
  return (
    new Intl.NumberFormat(locale === 'en' ? 'en-US' : locale, {
      style: 'currency',
      currency: 'MXN',
      currencyDisplay: 'narrowSymbol',
    }).format(cents / 100) + ' MXN'
  );
}
export function validClabe(value: string) {
  if (!/^\d{18}$/.test(value)) return false;
  const weights = [3, 7, 1];
  const sum = [...value.slice(0, 17)].reduce(
    (total, digit, i) => total + ((Number(digit) * weights[i % 3]!) % 10),
    0,
  );
  return (10 - (sum % 10)) % 10 === Number(value[17]);
}
export const AuthInput = z
  .object({
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    password: z.string().min(8).max(128),
  })
  .strict();
export const ProfileInput = z
  .object({
    name: z.string().trim().min(1).max(80),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    logo: z.string().max(1400000).nullable().optional(),
  })
  .strict();
export const BankInput = z
  .object({
    alias: z.string().trim().min(1).max(255),
    holderName: z.string().trim().min(1).max(255),
    holderType: z.enum(['person', 'company']),
    clabe: z.string().refine(validClabe),
  })
  .strict();
export const MoneyInput = z.string().refine((value) => {
  try {
    parseMxn(value);
    return true;
  } catch {
    return false;
  }
});
export const CreateQrInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('generic') }).strict(),
  z
    .object({
      type: z.literal('custom'),
      amount: MoneyInput,
      concept: z.string().trim().min(1).max(40),
      expiration: z.number().int().min(360).max(31536000).optional(),
    })
    .strict(),
]);
export type CreateQr = z.infer<typeof CreateQrInput>;
export type BankRegistration = z.infer<typeof BankInput>;
export type BankStatus = 'none' | 'pending' | 'active' | 'rejected';
export interface Business {
  id: string;
  name: string | null;
  color: string | null;
  logoUrl: string | null;
  bankAlias: string | null;
  clabeLast4: string | null;
  bankAccountStatus: BankStatus;
}
export interface User {
  id: string;
  email: string;
}
export interface Qr {
  id: string;
  type: 'generic' | 'custom';
  amountCents: number;
  concept: string | null;
  qrString: string;
  expiresAt: number | null;
  walletStatus: 'none' | 'apple' | 'google';
  active: boolean;
  createdAt: number;
}
export interface Payment {
  id: string;
  qrId: string;
  amountCents: number;
  concept: string | null;
  datePaid: number;
  simulated: boolean;
}
export interface SessionResponse {
  user: User;
  business: Business;
}
export interface RuntimeConfig {
  mode: 'mock' | 'live';
  devTools: boolean;
}
export interface WalletPass {
  provider: 'mock';
  platform: 'apple' | 'google';
  businessName: string;
  qr: Qr;
}
export function qrStatus(qr: Pick<Qr, 'active' | 'expiresAt'>, now = Date.now()) {
  return !qr.active
    ? 'inactive'
    : qr.expiresAt !== null && qr.expiresAt <= now
      ? 'expired'
      : 'active';
}
