/**
 * The ONE classification of why a policy read failed — the question that decides whether a
 * stored policy snapshot may still govern a run (see `snapshotMayGovern`).
 *
 *   unreachable  the platform could not be reached or is down: a network error (undici
 *                `TypeError: fetch failed`, ECONNREFUSED / ENOTFOUND / ETIMEDOUT …), an
 *                abort / timeout, or HTTP 5xx. Nothing newer can be read, so the last-known
 *                policy is the best enforceable one.
 *   refused      the platform ANSWERED and said no (HTTP 401/403, a rejected editor key). A
 *                stale snapshot must not paper over a revoked credential.
 *   other        anything else — treated as `refused` by the snapshot rule (strict validity).
 *
 * `throwIfSignedIn` (policyGates.ts) tags the errors it raises from the key probe, so the
 * verdict `probeEditorKey` already reached is carried, not re-derived.
 */

export type ReadFailureKind = "unreachable" | "refused" | "other";

const KIND = Symbol.for("builderforce.policyReadFailureKind");

const NETWORK_CODES = new Set([
  "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT",
]);
const NETWORK_MESSAGE = /fetch failed|network|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|timed out|timeout|socket hang up/i;

/** Mark an error with the verdict already reached for it. */
export function tagReadFailure<E extends Error>(error: E, kind: ReadFailureKind): E {
  (error as unknown as Record<symbol, unknown>)[KIND] = kind;
  return error;
}

/** A server that did not answer is an outage; a key that may not act in the workspace is a refusal. */
function parkedKind(reason: unknown): ReadFailureKind {
  if (reason === "unreachable") return "unreachable";
  if (reason === "editor_key_required" || reason === "sign_in_required") return "refused";
  return "other";
}

function classifyOne(error: unknown): ReadFailureKind | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const tagged = (error as Record<symbol, unknown>)[KIND];
  if (tagged === "unreachable" || tagged === "refused" || tagged === "other") return tagged;
  const { status, code, name } = error as { status?: unknown; code?: unknown; name?: unknown };
  // The selected workspace could not be re-scoped (`WorkspaceParkedError`): the recorded reason is the verdict.
  if (code === "workspace_parked") return parkedKind((error as { park?: { reason?: unknown } }).park?.reason);
  if (typeof status === "number") {
    if (status === 401 || status === 403) return "refused";
    if (status >= 500) return "unreachable";
    return "other";
  }
  if (typeof code === "string" && NETWORK_CODES.has(code)) return "unreachable";
  if (name === "AbortError" || name === "TimeoutError") return "unreachable";
  if (error instanceof Error && NETWORK_MESSAGE.test(error.message)) return "unreachable";
  return undefined;
}

/** Classify a caught read failure, following its `cause` chain (undici nests the real code there). */
export function readFailureKind(error: unknown): ReadFailureKind {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current != null; depth++) {
    const kind = classifyOne(current);
    if (kind) return kind;
    current = (current as { cause?: unknown }).cause;
  }
  return "other";
}
