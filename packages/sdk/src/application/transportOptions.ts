import type { PerCallOptions } from '../domain/types';
import type { RequestOptions } from '../infrastructure/httpClient';

/**
 * Pull SDK-level transport options (timeout, signal, idempotency key) out of the
 * params object so they don't get JSON-serialized into the request body.
 * Returns the request options AND the cleaned-up body. The ONE splitter every API
 * class (`ChatCompletionsApi`, `EmbeddingsApi`, `ImagesApi`) uses.
 */
export function splitTransportOptions<P extends PerCallOptions>(params: P): {
  body: Record<string, unknown>;
  request: RequestOptions;
} {
  const { timeoutMs, signal, idempotencyKey, ...rest } = params;
  const headers: Record<string, string> = {};
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  return {
    body: rest as unknown as Record<string, unknown>,
    request: {
      timeoutMs,
      signal,
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    },
  };
}
