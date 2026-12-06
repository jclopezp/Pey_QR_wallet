import type { TextKey } from './i18n';
export class RequestError extends Error {
  constructor(
    public code: TextKey,
    public fields: string[] = [],
  ) {
    super(code);
  }
}
let csrf: Promise<string> | undefined;
async function token() {
  csrf ??= fetch('/api/auth/csrf', { credentials: 'same-origin' })
    .then(async (r) => {
      if (!r.ok) throw new RequestError('network_error');
      return ((await r.json()) as { token: string }).token;
    })
    .catch((e) => {
      csrf = undefined;
      throw e;
    });
  return csrf;
}
export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  idempotencyKey?: string,
): Promise<T> {
  try {
    const headers: Record<string, string> = {};
    if (method !== 'GET') {
      headers['content-type'] = 'application/json';
      headers['x-csrf-token'] = await token();
    }
    if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
    const response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
    const data = await response.json();
    if (!response.ok) {
      if (data.code === 'csrf_invalid') csrf = undefined;
      throw new RequestError(data.code ?? 'internal_error', data.fields ?? []);
    }
    return data as T;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError('network_error');
  }
}
