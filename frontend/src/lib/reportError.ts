import { SessionChangedError } from './activeCanvasSyncStatus';
import { apiRequest, ApiRequestError } from './apiClient';
import { AUTH_API_URL } from './auth';
import { getExistingVisitorId } from './visitor';
import { getVisitId } from './visitorJourney';
import { AMBIENT_REQUEST_ERRORS, ApiTransportError } from './errors/transportFailure';

/**
 * The ONE Product Quality ingest origin every reporter on the web app posts to.
 *
 * It was computed in the root layout and prop-drilled down to the reporter
 * panel, which meant a surface that wanted to report an error had to be handed
 * a value it could derive itself — and an error boundary, which sits ABOVE the
 * props, could not report at all. It is a constant of the deployment, so it
 * lives with the reporting functions that consume it.
 */
export const QUALITY_INGEST_ENDPOINT = `${AUTH_API_URL}/api/quality-ingest`;

/** Fields to pre-fill the reporter when opened from an existing error. */
export interface ReportErrorPrefill {
  title?: string;
  message?: string;
  url?: string;
}

/** Global bus so a root-level surface (the API-error toast) can open the shared
 *  reporter panel, which lives lower in the tree inside the project scope. */
export const REPORT_ERROR_EVENT = 'bf:report-error';

/** Request the app-wide Report-error panel to open (optionally pre-filled). */
export function requestReportError(prefill?: ReportErrorPrefill): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ReportErrorPrefill>(REPORT_ERROR_EVENT, { detail: prefill ?? {} }));
}

export interface ReportErrorInput {
  message: string;
  title?: string;
  url?: string;
  level?: 'fatal' | 'error' | 'warning' | 'info';
}

/**
 * File a user-reported error into Builderforce.ai's product Quality feed. The
 * collector key fixes the destination, so reporting never depends on the
 * visitor having an account or choosing one of their own projects.
 */
export async function reportProductError(
  input: ReportErrorInput,
  endpoint: string = QUALITY_INGEST_ENDPOINT,
): Promise<{ accepted: number }> {
  return sendProductError({ ...input, source: 'manual' }, endpoint);
}

/** Automatically persist a global API failure to the same product project. */
export async function reportProductApiError(
  input: ReportErrorInput & { context?: Record<string, unknown> },
  endpoint: string = QUALITY_INGEST_ENDPOINT,
): Promise<{ accepted: number }> {
  return sendProductError({ ...input, source: 'api-client' }, endpoint);
}

/**
 * Persist a React render crash — the ONE class of front-end failure nothing was
 * logging.
 *
 * An error boundary is the reason: it stops the exception before it reaches
 * `window.onerror`, so the browser-error listeners in `QualityErrorReporter`
 * never observe the crash that just replaced the whole page with a fallback.
 * Every boundary calls this from `componentDidCatch`, which is where React
 * permits side effects.
 *
 * Fire-and-forget by contract: a boundary is already the last line of defence,
 * so a failed report must never throw a second error out of it.
 */
export function reportRenderCrash(
  error: Error,
  details: { boundary: string; componentStack?: string | null },
): void {
  if (typeof window === 'undefined') return;
  void reportBackgroundFailure({
    source: 'render-crash',
    title: error.name || 'RenderCrash',
    message: error.message || 'React render crash with no message',
    url: window.location.href,
    level: 'fatal',
    context: {
      boundary: details.boundary,
      stack: error.stack,
      componentStack: details.componentStack ?? undefined,
      page: window.location.pathname,
    },
  });
}

/**
 * Report a failure from a path that must not be failed BY the report — the ONE
 * place the ingest's own rejection is allowed to stop.
 *
 * Background reporters share a shape: a render boundary, a fire-and-forget store,
 * anything whose user-visible outcome has already happened. Each one needs the
 * report attempted and none of them can do anything useful if attempting it
 * throws, so each one used to end in its own discarding `.catch(() => {})`. That
 * is the same terminal decision written once per caller, which is how a codebase
 * accumulates silent catches that are individually defensible and collectively
 * a blind spot.
 *
 * So the decision lives here, once, and it RESOLVES rather than discards: the
 * boolean says whether the report landed. A caller that has somewhere better to
 * put that answer can read it; a caller that genuinely has nowhere — a boundary
 * that is already the last line of defence — ignores it with `void` and cannot
 * raise a second error out of the first.
 *
 * Deliberately never rethrows and never retries. A retry loop in a crash path is
 * how one unreachable API becomes a request storm, which is also why the send
 * treats ambient transport failures as expected.
 */
export async function reportBackgroundFailure(
  input: ReportErrorInput & {
    context?: Record<string, unknown>;
    source?: 'manual' | 'api-client' | 'render-crash';
  },
): Promise<boolean> {
  try {
    const { source = 'api-client', ...rest } = input;
    await sendProductError({ ...rest, source }, QUALITY_INGEST_ENDPOINT);
    return true;
  } catch {
    return false;
  }
}

/**
 * A `.catch` handler for a read whose absence the screen tolerates: it RECORDS why
 * (`reportBackgroundFailure`, warning level) and resolves to `fallback`. The bare
 * `.catch(() => null)` it replaces discarded the reason, which is how a read that
 * always fails looks, to everyone, like an empty result. A request failure the HTTP
 * client already surfaced (`ApiRequestError`, `ApiTransportError`) is not reported again.
 *
 *   const site = await api.site(id).catch(recordedFailure('Reading the site', null));
 */
export function recordedFailure<T>(what: string, fallback: T): (caught: unknown) => T {
  return (caught) => {
    // The transport already surfaced a failed request: a second report would double-count it. A changed session is no failure.
    if (caught instanceof ApiRequestError || caught instanceof ApiTransportError || caught instanceof SessionChangedError) return fallback;
    const reason = caught instanceof Error ? caught.message : String(caught);
    void reportBackgroundFailure({ message: `${what}: ${reason}`, level: 'warning' });
    return fallback;
  };
}

/**
 * A report must survive a bad `message` rather than be rejected for one.
 *
 * A caller in a crash path is exactly where a non-string slips past the type:
 * the gateway's nested 429 envelope (`{ error: { message, code, type, details } }`)
 * did precisely that, and the ingest answered `400 {"error":"message is
 * required"}` — so the one request whose entire job is to preserve the
 * diagnostic threw it away, silently, at the moment it mattered most.
 * `apiClient` no longer produces an object message; this is the floor
 * underneath it, for every caller and every future envelope shape.
 */
function reportMessage(message: unknown): string {
  if (typeof message === 'string' && message.trim()) return message;
  if (message instanceof Error && message.message) return message.message;
  // An object here is a bug upstream, but a readable report beats a lost one.
  if (message !== null && message !== undefined) {
    try {
      const serialized = JSON.stringify(message);
      if (serialized && serialized !== '{}') return serialized;
    } catch {
      /* circular — fall through to the constant below */
    }
  }
  return 'Unknown error (no message supplied)';
}

/** The opaque ids, or nothing. Reading the visit token would MINT one, so it is
 *  only read when a visitor id already exists — an error must not be the thing
 *  that starts tracking someone who was never tracked. */
function visitorIdentity(): { visitorId?: string; visitId?: string } {
  const visitorId = getExistingVisitorId();
  if (!visitorId) return {};
  const visitId = getVisitId();
  return visitId ? { visitorId, visitId } : { visitorId };
}

async function sendProductError(
  input: ReportErrorInput & { source: 'manual' | 'api-client' | 'render-crash'; context?: Record<string, unknown> },
  endpoint: string,
): Promise<{ accepted: number }> {
  const result = await apiRequest<{ accepted?: number }>('/product-report', {
    method: 'POST',
    auth: 'none',
    baseUrl: endpoint.replace(/\/$/, ''),
    // The visitor and visit ride along so an ANONYMOUS error is answerable.
    // Without them a report said "a TypeError happened on /pricing" and nothing
    // more: which session hit it, what they had asked for a minute earlier, and
    // whether they left straight afterwards were all unanswerable — for exactly
    // the visitors the funnel is about. Opaque ids; they identify no account and
    // grant no access. `getExistingVisitorId` deliberately does not MINT one:
    // an error must not be the thing that starts tracking someone.
    body: JSON.stringify({
      ...input,
      message: reportMessage(input.message),
      ...visitorIdentity(),
    }),
    // The panel renders ingest failures itself; do not create another global
    // API-error toast (and another automatic product report) for this request.
    // The ambient list includes status 0 — the case it matters for most: when the
    // API is unreachable EVERY call fails, this one too, and without 0 the
    // reporter's own failure would raise another report, which would fail, forever.
    expectedErrors: AMBIENT_REQUEST_ERRORS,
  });

  if (result.accepted !== 1) throw new Error('Could not record the report');
  return { accepted: result.accepted };
}
