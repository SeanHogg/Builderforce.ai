/**
 * The shared per-call TIMEOUT + abort + network-error classification every vendor HTTP call rides.
 */

import { observeUpstream, type VendorEgress } from './call';
import { RequestAbortedError, VendorRetryableError, WorkerSubrequestExhaustedError, isSubrequestCapMessage } from './errors';
import { errorMessageOf } from '../../../../domain/shared/errors';

/**
 * Per-vendor-call timeout *default*. The caller (SDK) sets the *outer* deadline
 * for the whole request; this is the *inner* deadline for one vendor attempt.
 * When a vendor hangs (e.g. OpenRouter free-tier queueing under load), the
 * inner timeout fires first, the dispatcher advances to the next candidate,
 * and the caller still has budget left for another try.
 *
 * 25s gives a 60s outer-budget room for ~2 attempts (incl. retry overhead).
 *
 * Per-call override via `VendorCallParams.timeoutMs` — used by the premium
 * routing path to extend this to 60s for PREMIUM-tier models that legitimately
 * take 30-50s (long-context tailoring, structured extraction). See
 * `PREMIUM_VENDOR_CALL_TIMEOUT_MS` in LlmProxyService for the premium value.
 */
export const DEFAULT_VENDOR_CALL_TIMEOUT_MS = 25_000;

/**
 * Hard ceiling on any per-call timeout override. A caller can opt a single long
 * call into a larger inner budget via `body._builderforce.vendorTimeoutMs`
 * (see `resolveVendorTimeoutOverride` in LlmProxyService) regardless of plan —
 * but never beyond this clamp. Pinned to the premium routing budget so a
 * non-premium tenant's one-off long call can reach the same 60s extended budget
 * the premium path already uses, without letting an arbitrary value hold a
 * Worker isolate (and its subrequest budget) open indefinitely.
 */
export const MAX_VENDOR_CALL_TIMEOUT_MS = 60_000;

/**
 * Wrap a vendor fetch in a per-call timeout. On timeout, abort the underlying
 * request AND throw a `VendorRetryableError` so the dispatcher advances. On
 * any other network error, surface as a retryable error too — dispatcher
 * already classifies these as cascade-eligible.
 *
 * Exported so the image-generation vendors (`../imageVendors/`) reuse the
 * same timeout + classification path instead of duplicating it. The vendor id
 * is typed as `string` because the chat-side `VendorId` enum doesn't include
 * image vendor ids (different registries); the value flows into
 * `VendorRetryableError.vendorId` (also `string`) without a cast.
 */
export async function fetchWithVendorTimeout(
  vendorId: string,
  model: string,
  endpoint: string,
  init: RequestInit,
  timeoutMsArg?: number,
  externalSignal?: AbortSignal,
  /** Route this call through an alternate origin instead of the Worker's own
   *  `fetch` — see {@link VendorEgress}. Every other behaviour (deadline, external
   *  abort, subrequest-cap sentinel, error classification) is identical, which is
   *  the point of putting the seam HERE: one choke point, no per-vendor variants. */
  egress?: VendorEgress,
  /** See `VendorCallParams.observeHeaders`. */
  observeHeaders?: (headers: Headers) => void,
): Promise<Response> {
  const timeoutMs = timeoutMsArg && timeoutMsArg > 0 ? timeoutMsArg : DEFAULT_VENDOR_CALL_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // Fold the caller's cancellation into this fetch's controller so an external
  // abort (execution cancelled mid-run) stops the in-flight request — and is
  // distinguishable from the timeout below so the cascade stops instead of
  // failing over. Cheap no-op when no signal is passed (normal traffic).
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    const response = await (egress
      ? egress(endpoint, init, controller.signal)
      : fetch(endpoint, { ...init, signal: controller.signal }));
    observeUpstream(observeHeaders, response);
    return response;
  } catch (err) {
    if (externalSignal?.aborted) {
      throw new RequestAbortedError(vendorId, model);
    }
    if (controller.signal.aborted) {
      throw new VendorRetryableError(vendorId, model, 408, `vendor timed out after ${timeoutMs}ms`);
    }
    const msg = errorMessageOf(err);
    // Cloudflare's per-invocation subrequest cap. Every later `fetch()` from
    // this isolate will throw the same thing, so trying the next vendor in
    // the cascade is guaranteed to burn budget on 0ms identical failures —
    // raise a sentinel error the dispatcher recognises and propagates
    // immediately. Caught BEFORE the generic `network:` wrap so the
    // dispatcher sees the typed error class, not a `VendorRetryableError`.
    if (isSubrequestCapMessage(msg)) {
      throw new WorkerSubrequestExhaustedError(vendorId, model, msg);
    }
    throw new VendorRetryableError(vendorId, model, 0, `network: ${msg}`);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
