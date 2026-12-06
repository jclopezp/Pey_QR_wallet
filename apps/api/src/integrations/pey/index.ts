import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { BankInput, type BankRegistration } from '@buzzqr/shared';
export class ApiError extends Error {
  constructor(
    public code: string,
    public status = 400,
  ) {
    super(code);
  }
}
const BankResult = z.object({
  id: z.string().min(1),
  codiStatus: z.enum(['PENDING', 'PROCESSING', 'ACTIVE', 'ERROR']),
});
const QrResult = z.object({ id: z.string().min(1), qrString: z.string().min(1) });
const QrRequest = z.object({
  amount: z.number().nonnegative(),
  concept: z.string().max(40).optional(),
  expiration: z.number().int().min(360).optional(),
  bankAccountId: z.string().min(1),
  metadata: z.object({ qrId: z.string(), businessId: z.string() }),
});
export type QrRequest = z.infer<typeof QrRequest>;
export interface PeyClient {
  createQr(input: QrRequest): Promise<z.infer<typeof QrResult>>;
  createBankAccount(input: BankRegistration): Promise<z.infer<typeof BankResult>>;
  getBankAccount(id: string): Promise<z.infer<typeof BankResult>>;
}
export class MockPeyClient implements PeyClient {
  async createQr(input: QrRequest) {
    QrRequest.parse(input);
    const id = `mock-${randomUUID()}`;
    return { id, qrString: `DEMO-NOT-A-PAYMENT:${id}` };
  }
  async createBankAccount(input: BankRegistration) {
    BankInput.parse(input);
    return { id: `mock-${randomUUID()}`, codiStatus: 'PENDING' as const };
  }
  async getBankAccount(id: string) {
    return { id, codiStatus: 'ACTIVE' as const };
  }
}
export class LivePeyClient implements PeyClient {
  constructor(
    private baseUrl: string,
    private key: string,
    private transport: typeof fetch = fetch,
  ) {}
  private async request<T>(path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
    try {
      const response = await this.transport(new URL(path, this.baseUrl), {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
      });
      if (!response.ok)
        throw new ApiError(
          response.status === 401 || response.status === 403
            ? 'pey_unauthorized'
            : response.status === 400
              ? 'pey_invalid_request'
              : 'pey_unavailable',
          502,
        );
      const parsed = schema.safeParse(await response.json());
      if (!parsed.success) throw new ApiError('pey_unknown', 502);
      return parsed.data;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError('pey_unavailable', 502);
    }
  }
  createQr(input: QrRequest) {
    return this.request('/codi/qr', QrResult, QrRequest.parse(input));
  }
  createBankAccount(input: BankRegistration) {
    const data = BankInput.parse(input);
    return this.request('/bank-account', BankResult, {
      alias: data.alias,
      name: data.holderName,
      clabe: data.clabe,
      entity: data.holderType === 'person' ? 'PERSON' : 'BUSINESS',
    });
  }
  getBankAccount(id: string) {
    return this.request(`/bank-account/${encodeURIComponent(id)}`, BankResult);
  }
}
export function bankStatus(status: z.infer<typeof BankResult>['codiStatus']) {
  return status === 'ACTIVE'
    ? ('active' as const)
    : status === 'ERROR'
      ? ('rejected' as const)
      : ('pending' as const);
}
