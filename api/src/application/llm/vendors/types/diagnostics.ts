/**
 * Redacted evidence about ONE failed upstream call — captured by the shared transport and
 * attached to whichever vendor error the status ladder throws.
 */

import { VendorFatalError, VendorRetryableError, VendorSchemaError } from './errors';

/**
 * Response headers worth keeping off a FAILED upstream call — the correlation
 * identifiers a provider's own support team asks for first.
 *
 * Strictly an allowlist, and deliberately a narrow one: a diagnostic that a human
 * will paste into a partner ticket must not be able to carry a `set-cookie`, an
 * `authorization` echo, or anything else the upstream happened to reflect back.
 * Nothing here is secret — these are request ids, edge node ids, and timestamps.
 *
 * `cf-ray` / `server` earn their place because they are how you tell an EDGE
 * rejection from an API rejection: when a provider's CDN refuses a request before
 * the key is ever validated, the body is an HTML block page and these headers are
 * the only machine-readable evidence of who refused it. That distinction is
 * exactly what Kimi Code's hosted 403 turns on.
 */
const UPSTREAM_CORRELATION_HEADERS: readonly string[] = [
  'cf-ray', 'content-type', 'date', 'request-id', 'server', 'x-amzn-requestid',
  'x-envoy-upstream-service-time', 'x-msedge-ref', 'x-request-id', 'x-trace-id',
];

/**
 * Machine-readable evidence about ONE failed upstream call, safe to show an
 * operator and to attach — redacted — to a provider support ticket.
 *
 * Carries no request body, no prompt, and no credential: only where the call went,
 * what came back, and the identifiers needed to correlate it on the provider's side.
 */
export interface UpstreamDiagnostic {
  /** Origin + path of the endpoint called. Query string dropped — it can carry keys. */
  endpoint: string;
  /** The status the UPSTREAM returned, before any gateway normalization. */
  status: number;
  /** Allowlisted correlation headers, lowercased. */
  headers: Record<string, string>;
  /** True when the body was an HTML page rather than the provider's JSON error
   *  envelope — the signature of a CDN/WAF block that ran BEFORE the API saw the
   *  credential, which is a different problem from a rejected key. */
  edgeBlocked: boolean;
  /** The provider's OWN words about the failure — the error envelope's message, or the
   *  plain-text body when there is no envelope — whitespace-collapsed, bounded, and with
   *  anything credential-shaped masked. Absent for an HTML page (`edgeBlocked` already
   *  says what that is) and for an empty body.
   *
   *  The headers alone cannot tell a support desk WHICH refusal happened: a Qwen Token
   *  Plan 429 whose window is spent and a gateway throttle carry the identical status and
   *  correlation ids, and the trace an operator pasted for one of those was unanswerable
   *  without this line. */
  providerMessage?: string;
  observedAt: string;
}

const PROVIDER_MESSAGE_MAX_CHARS = 300;

/** Bearer values, prefixed API keys, and long opaque runs. A provider error message has no
 *  reason to echo a credential, but this string is pasted into a third party's ticket
 *  system, so anything that LOOKS like one is masked rather than trusted. A run must carry
 *  a digit to count: real keys do, and snake_case error codes (`token_quota_exceeded_…`)
 *  are exactly the words the message exists to keep. */
const CREDENTIAL_SHAPED = /\bBearer\s+\S+|\b(?:sk|pk|rk|xai)[-_](?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{12,}|(?=[A-Za-z0-9_+/=-]*\d)[A-Za-z0-9_+/=-]{32,}/gi;

function isHtmlBody(bodyText: string): boolean {
  return /^\s*(<!doctype\s+html|<html\b)/i.test(bodyText);
}

/** The provider's message out of a failed response body — see {@link UpstreamDiagnostic.providerMessage}. */
function redactedProviderMessage(bodyText: string): string | undefined {
  if (!bodyText.trim() || isHtmlBody(bodyText)) return undefined;
  let text: string;
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: unknown } | string; message?: unknown } | null;
    const envelope = parsed?.error;
    text = typeof envelope === 'string' ? envelope
      : typeof envelope?.message === 'string' ? envelope.message
      : typeof parsed?.message === 'string' ? parsed.message
      : bodyText;
  } catch {
    // Not JSON: a gateway or throttle answering in plain text IS the message.
    text = bodyText;
  }
  const flat = text.replace(/\s+/g, ' ').trim().replace(CREDENTIAL_SHAPED, '[redacted]');
  return flat ? flat.slice(0, PROVIDER_MESSAGE_MAX_CHARS) : undefined;
}

/** Capture the redacted diagnostic for a failed upstream response. */
function captureUpstreamDiagnostic(
  endpoint: string,
  status: number,
  responseHeaders: Headers,
  bodyText: string,
): UpstreamDiagnostic {
  const headers: Record<string, string> = {};
  for (const name of UPSTREAM_CORRELATION_HEADERS) {
    const value = responseHeaders.get(name);
    if (value) headers[name] = value.slice(0, 200);
  }
  let safeEndpoint = endpoint;
  try {
    const url = new URL(endpoint);
    safeEndpoint = `${url.origin}${url.pathname}`;
  } catch {
    // A non-URL endpoint is already opaque. Assign explicitly so this intentional
    // fallback remains visible to the silent-catch ratchet and future reviewers.
    safeEndpoint = endpoint;
  }
  const providerMessage = redactedProviderMessage(bodyText);
  return {
    endpoint: safeEndpoint,
    status,
    headers,
    edgeBlocked: isHtmlBody(bodyText),
    ...(providerMessage ? { providerMessage } : {}),
    observedAt: new Date().toISOString(),
  };
}

/**
 * Classify a failed upstream response and throw — carrying the redacted diagnostic on
 * whatever error `classify` raises.
 *
 * THE single seam every vendor's non-OK branch goes through. It exists because the
 * capture used to live only in the shared OpenAI-compatible transport: the hand-rolled
 * vendors (SuperGrok, Codex, Anthropic, Bedrock) threw bare errors, so their failed
 * "Test connection" rendered no trace at all and an operator had nothing to send xAI.
 * A new vendor that routes its failure through here gets the evidence for free; one
 * that throws directly is the gap this closed.
 */
export function throwWithUpstreamDiagnostic(
  endpoint: string,
  response: Pick<Response, 'status' | 'headers'>,
  bodyText: string,
  classify: () => never,
): never {
  const diagnostic = captureUpstreamDiagnostic(endpoint, response.status, response.headers, bodyText);
  try {
    classify();
  } catch (err) {
    throw withUpstreamDiagnostic(err, diagnostic);
  }
}

/** Attach `diagnostic` to a vendor error on its way out, so every throw site in the
 *  status ladder carries it without repeating the field at each `new`. Returns the
 *  error so callers can `throw withUpstreamDiagnostic(err, d)`. */
function withUpstreamDiagnostic(error: unknown, diagnostic: UpstreamDiagnostic): unknown {
  if (error instanceof VendorRetryableError
    || error instanceof VendorFatalError
    || error instanceof VendorSchemaError) {
    error.diagnostic = diagnostic;
  }
  return error;
}
