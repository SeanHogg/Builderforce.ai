/**
 * The ONE authenticated transport a host gives the workforce's platform clients (agent memory, checkpoints, inbox):
 * `path` is an API path (`/api/workforce/memory?...`), the host's authenticated client adds the origin and the session.
 * It answers the status and the parsed body; it THROWS only when the request could not be made at all.
 */
export type FetchJson = (path: string, init?: RequestInit) => Promise<{ status: number; body: unknown }>;

/** A platform call that answered outside 2xx: the status and the parsed body ride along so a caller can read the refusal. */
export class PlatformCallError extends Error {
  constructor(message: string, readonly status: number, readonly body: unknown) {
    super(message);
    this.name = "PlatformCallError";
  }
}

/** One platform call: `body` (when given) goes as JSON, `signal` gives it up. */
export interface PlatformRequest {
  method: string;
  path: string;
  body?: unknown;
  signal?: AbortSignal | undefined;
}

/**
 * The ONE platform call of the workforce's clients (agent memory, checkpoint, inbox, canvas tool): a 2xx answer's body is
 * returned, anything else THROWS a {@link PlatformCallError} (`<label> failed (<status>).`).
 */
export async function callPlatform<T = unknown>(fetchJson: FetchJson, label: string, { method, path, body, signal }: PlatformRequest): Promise<T> {
  const answer = await fetchJson(path, {
    method,
    ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
    ...(signal ? { signal } : {}),
  });
  if (answer.status < 200 || answer.status >= 300) throw new PlatformCallError(`${label} failed (${answer.status}).`, answer.status, answer.body);
  return answer.body as T;
}

/** Why a call failed: the reason the API gave in its `{ error }`, else its status, else what the transport threw. */
export function refusalReason(error: unknown): string {
  if (!(error instanceof PlatformCallError)) return error instanceof Error && error.message ? error.message : String(error);
  const given = (error.body as { error?: unknown } | null)?.error;
  return typeof given === "string" && given ? given : `status ${error.status}`;
}

/** The API's refusal code, off either transport's error: in the answer's body, or on the error itself. */
export function refusalCodeOf(error: unknown): unknown {
  const { body, code } = (error ?? {}) as { body?: { code?: unknown } | null; code?: unknown };
  return body?.code ?? code;
}

/** The status a transport error carries. Undefined: the request had no answer. */
function statusOf(error: unknown): number | undefined {
  const status = error instanceof Error ? (error as { status?: unknown }).status : undefined;
  return typeof status === "number" ? status : undefined;
}

/** A 4xx answer will not change by asking again; anything else may. Every host's transport error carries its `status`. */
export function isFinalRefusal(error: unknown): boolean {
  const status = statusOf(error) ?? 0;
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

/** What was written to is gone, or is not this person's to write (404, 403). Signing in again does not cure it, as it does a 401. */
export function isGoneOrForbidden(error: unknown): boolean {
  const status = statusOf(error);
  return status === 403 || status === 404;
}

/**
 * The ONE reading of a platform answer as {@link FetchJson}'s `{ status, body }`: an empty body is `null`, anything else
 * must be JSON — a body that is not JSON THROWS with the status and why (never a bare `SyntaxError`), since an answer a
 * host cannot read is a failure to report, not an empty success. Every host's transport (the web page's, the VS Code
 * host's, the session container's) reads its response through this.
 */
export async function readJsonResponse(response: { status: number; text(): Promise<string> }): Promise<{ status: number; body: unknown }> {
  const text = await response.text();
  if (!text) return { status: response.status, body: null };
  try {
    return { status: response.status, body: JSON.parse(text) as unknown };
  } catch (error) {
    throw new Error(`The platform answered ${response.status} with a body that is not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}
