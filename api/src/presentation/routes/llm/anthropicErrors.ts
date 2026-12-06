/**
 * Anthropic's error envelope for `POST /v1/messages`.
 *
 * The shared gate pipeline refuses in the gateway's own JSON (`{ error, code, … }`); the
 * Claude Agent SDK / `@anthropic-ai/sdk` only understands
 * `{ type: 'error', error: { type, message } }` and keys its retry behaviour off `type`.
 * This maps a refusal into that shape — used by `/v1/messages` ONLY, so the chat endpoint's
 * envelope is untouched. The gateway `code` rides along inside `error` for callers that
 * want the precise reason; status, `Retry-After` and the other headers are preserved.
 */
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';

export type AnthropicErrorType =
  | 'invalid_request_error' | 'authentication_error' | 'permission_error' | 'not_found_error'
  | 'request_too_large' | 'rate_limit_error' | 'api_error' | 'overloaded_error';

/** Anthropic's documented type for an HTTP status (402 has none: a payment gate is a permission refusal). */
export function anthropicErrorType(status: number): AnthropicErrorType {
  switch (status) {
    case 401: return 'authentication_error';
    case 402: case 403: return 'permission_error';
    case 404: return 'not_found_error';
    case 413: return 'request_too_large';
    case 429: return 'rate_limit_error';
    case 529: return 'overloaded_error';
    default: return status >= 500 ? 'api_error' : 'invalid_request_error';
  }
}

export function anthropicErrorBody(status: number, message: string, code?: string) {
  return { type: 'error' as const, error: { type: anthropicErrorType(status), message, ...(code ? { code } : {}) } };
}

/** The refusal text of a gateway body: `error` as a string or `{ message }`, else `message`. */
function refusalMessage(body: Record<string, unknown> | null, fallback: string): string {
  const err = body?.error;
  if (typeof err === 'string') return err;
  if (err && typeof (err as { message?: unknown }).message === 'string') return (err as { message: string }).message;
  return typeof body?.message === 'string' ? body.message : fallback;
}

/** Re-shape a non-2xx gateway refusal as an Anthropic error; a 2xx (e.g. an idempotent replay) passes through. */
export async function toAnthropicErrorResponse(res: Response): Promise<Response> {
  if (res.ok) return res;
  let body: Record<string, unknown> | null = null;
  try { body = (await res.clone().json()) as Record<string, unknown>; }
  catch (error) { /* a non-JSON refusal still gets a typed envelope below */
    reportCaughtError(error, { source: 'presentation/routes/llm/anthropicErrors.ts', operation: 'toAnthropicErrorResponse' });
  }
  const headers = new Headers(res.headers);
  headers.set('content-type', 'application/json');
  headers.delete('content-length');
  const code = typeof body?.code === 'string' ? body.code : undefined;
  return new Response(
    JSON.stringify(anthropicErrorBody(res.status, refusalMessage(body, res.statusText || 'request refused'), code)),
    { status: res.status, headers },
  );
}
