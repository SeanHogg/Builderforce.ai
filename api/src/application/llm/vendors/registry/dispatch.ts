/**
 * Dispatch — walk a model chain across vendors (JSON and streaming surfaces).
 */

import { reportCaughtError, reportedFallback } from '../../../observability/caughtErrorReporter';
import { reasoningIntentOpts, reasoningParamsForModel } from '../../reasoningCapability';
import { declaredAttemptTimeoutMs, resolveAttemptTimeoutMs } from '../attemptTimeout';
import { createCascadeAccounts } from '../accountFailure';
import { ModelInputUnsupportedError, entryRefusesImages, requestCarriesImages } from '../capabilityGate';
import {
  VendorRetryableError,
  VendorFatalError,
  VendorSchemaError,
  WorkerSubrequestExhaustedError,
  RequestAbortedError,
  isEmptyChatResponse,
  SCHEMA_TOO_COMPLEX_REASON,
  type VendorCallParams,
  type VendorCallResult,
  type VendorEgress,
  type VendorId,
  type VendorModule,
  type VendorStreamResult,
} from '../types';
import {
  CascadeExhaustedError,
  diagnosticOf,
  kindForStatus,
  type DispatchAttempt,
  type DispatchParams,
  type DispatchResult,
  type StreamDispatchResult,
} from './dispatchTypes';
import { parseVendorPrefix, vendorForModel } from './lookups';
import { CATALOG_BY_VENDOR, MODULES_BY_ID } from './modules';

/**
 * Resolve a model id to its vendor + the un-prefixed id the vendor expects.
 *   - `openrouter/<x>` → vendor=openrouter, vendorModel=`<x>`
 *   - `cerebras/<x>`   → vendor=cerebras,   vendorModel=`<x>`
 *   - `ollama/<x>`     → vendor=ollama,     vendorModel=`<x>`
 *   - bare ids         → catalog lookup, vendorModel = the bare id
 */
function resolveVendorAndModel(model: string): { vendorId: VendorId; vendorModel: string } {
  const prefix = parseVendorPrefix(model);
  if (prefix) return { vendorId: prefix.vendor, vendorModel: prefix.modelId };
  return { vendorId: vendorForModel(model), vendorModel: model };
}

/**
 * Per-surface configuration for {@link dispatchInternal}. The JSON and streaming
 * dispatchers differ ONLY in these four points — the chain walk, key/skip
 * handling, error classification, cooldown-relevant `attempts[]`, and
 * exhaustion error are identical and live once below.
 */
interface SurfaceConfig<R extends VendorCallResult | VendorStreamResult> {
  /** Tags the {@link CascadeExhaustedError} and toggles its no-stream list. */
  kind: 'json' | 'stream';
  /** Function name for the empty-chain guard message. */
  fnName: string;
  /** Log prefix (`''` for JSON, `'stream '` for streaming). */
  logTag: string;
  /** False → vendor doesn't support this surface; the model is skipped+recorded. */
  supports: (mod: VendorModule) => boolean;
  /** The vendor call for this surface (`mod.call` vs `mod.callStream`). */
  invoke: (mod: VendorModule, params: VendorCallParams) => Promise<R>;
  /** Post-success validation; may throw VendorRetryableError (empty-200 check). */
  validate?: (result: R, vendorId: VendorId, vendorModel: string) => void;
}

/**
 * Shared cascade walk for both the JSON and streaming surfaces. Resolves each
 * model to its vendor, skips no-key (and, per `supports`, no-surface) vendors,
 * invokes the call, and on `VendorRetryableError` advances to the next model —
 * recording every attempt so the proxy can apply per-vendor cooldowns before
 * surfacing exhaustion. Subrequest-exhaustion and request-abort short-circuit
 * the chain; any other error bubbles up (fatal).
 */
async function dispatchInternal<R extends VendorCallResult | VendorStreamResult>(
  params: DispatchParams,
  cfg: SurfaceConfig<R>,
): Promise<R & { modelUsed: string; vendorUsed: VendorId; attempts: DispatchAttempt[] }> {
  const { env, modelChain, reasoningIntent, isCooled, onUpstreamHeaders, isAccountScoped, sharesAccountQuota, ...rest } = params;
  if (modelChain.length === 0) {
    throw new Error(`${cfg.fnName}: modelChain is empty`);
  }

  const attempts: DispatchAttempt[] = [];
  const skippedNoKey: string[] = [];
  const skippedNoStream: string[] = [];

  const skippedCooled: string[] = [];
  const skippedNoEgress: string[] = [];
  const skippedNoVision: string[] = [];
  // Account-level failures seen in THIS cascade — see `AccountScopeParams`.
  const accounts = createCascadeAccounts(attempts, { isAccountScoped, sharesAccountQuota });
  // Loop-invariant: does this request carry image input? Decides the vision gate below.
  const needsVision = requestCarriesImages(rest.messages);

  // A tenant's own runtime is an egress of LAST resort, not a general route: only a
  // vendor whose upstream the Worker cannot reach — Kimi Code's edge 403, or the
  // private address a self-hosted Ollama/FreeToken engine lives at — declares
  // `requiresLocalEgress`, and only that vendor is handed the transport. Loop-invariant,
  // so it is resolved once rather than per candidate.
  const { egress, ...restNoEgress } = rest as typeof rest & { egress?: VendorEgress };

  for (const model of modelChain) {
    const { vendorId, vendorModel } = resolveVendorAndModel(model);
    const mod = MODULES_BY_ID[vendorId];
    if (accounts.skips(vendorId, model)) continue;
    if (!cfg.supports(mod)) {
      skippedNoStream.push(`${vendorId}:${model}`);
      continue;
    }
    // Image input onto a model the catalog declares text-only is a guaranteed 400
    // (`MiniMax-M1 not support img`). Skip it before it costs an attempt; an
    // uncatalogued model is unknown, not text-only, and is still tried.
    if (needsVision && entryRefusesImages(CATALOG_BY_VENDOR.get(vendorId)?.get(vendorModel))) {
      skippedNoVision.push(`${vendorId}:${model}`);
      continue;
    }
    // Re-check cooldown from the second candidate onward — see `isCooled`. A store
    // failure must never block a dispatch, so an error degrades to "not cooled".
    if (isCooled && attempts.length > 0 && await isCooled(vendorId, model).catch(reportedFallback(false, { source: 'application/llm/vendors/registry.ts', operation: 'isCooled', context: { vendorId, model } }))) {
      skippedCooled.push(`${vendorId}:${model}`);
      continue;
    }
    // No runtime online and this vendor cannot be reached from the Worker: skip it the
    // way a missing key is skipped, rather than spending a subrequest on a call whose
    // outcome is already known. Trying anyway is not "optimistic" — the direct path is
    // ALWAYS the Worker's own egress (this registry never runs on the tenant's machine),
    // so the answer never varies by tenant: Kimi's edge returns an HTML 403 before the
    // key is read, and a private Ollama/FreeToken address is unroutable by definition.
    // The cost of pretending otherwise was not just a wasted round-trip: 403 classifies
    // as `not_entitled`, so routine traffic painted a VALID connected account red and
    // mailed its owners "your integration stopped working" — advice they cannot act on,
    // when the real remedy is to connect a runtime.
    if (mod.requiresLocalEgress && !egress) {
      skippedNoEgress.push(`${vendorId}:${model}`);
      continue;
    }
    const apiKey = vendorId === 'openrouter'
      ? (env.OPENROUTER_MODEL_KEYS?.[vendorModel] ?? mod.apiKeyFrom(env))
      : mod.apiKeyFrom(env);
    if (!apiKey) {
      skippedNoKey.push(`${vendorId}:${model}`);
      continue;
    }

    // Derive the reasoning param for THIS candidate, not for the chain. The full
    // chain id (prefix intact) is what classifies: `claude-opus-4-8` is the direct
    // Anthropic vendor (native `thinking`), while `openrouter/anthropic/claude-…`
    // speaks the OpenAI shape and correctly resolves to nothing. A family with no
    // reasoning support yields `undefined` → this attempt's body is untouched, so
    // the conservative "drop when unknown" default survives on every failover hop.
    // An OpenRouter hop is named by its upstream slug so the catalog-driven
    // `reasoning: { effort }` check (cost PRD D4) can see it; every other hop keeps
    // classifying on the chain id alone.
    const reasoningParams = reasoningIntent
      ? reasoningParamsForModel(model, reasoningIntent.execParams, {
          ...reasoningIntentOpts(reasoningIntent),
          ...(vendorId === 'openrouter' ? { openRouterSlug: vendorModel } : {}),
        })
      : undefined;

    // Without this gate every candidate in every cascade would be tunnelled through
    // someone's laptop. The `!egress` half is already settled by the skip above.
    const egressForVendor = mod.requiresLocalEgress ? { egress } : {};

    // This candidate's deadline: the dispatch's budget, raised to the model's declared
    // floor (a frontier/large model must not inherit the free plan's 15s fast-fail).
    const attemptTimeoutMs = resolveAttemptTimeoutMs(rest.timeoutMs, declaredAttemptTimeoutMs(mod, vendorModel));

    const startedAt = Date.now();
    try {
      const result = await cfg.invoke(mod, {
        ...restNoEgress,
        ...egressForVendor,
        apiKey,
        model: vendorModel,
        ...(onUpstreamHeaders ? { observeHeaders: (headers: Headers) => onUpstreamHeaders(model, vendorId, headers) } : {}),
        ...(attemptTimeoutMs ? { timeoutMs: attemptTimeoutMs } : {}),
        ...(reasoningParams ? { extraBody: { ...rest.extraBody, ...reasoningParams } } : {}),
      });
      cfg.validate?.(result, vendorId, vendorModel);
      // `modelUsed` echoes what the caller asked for (with prefix preserved).
      return { ...result, modelUsed: model, vendorUsed: vendorId, attempts };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      // Worker hit Cloudflare's per-invocation subrequest cap — every future
      // fetch from this isolate is guaranteed to throw the same thing. Stop the
      // cascade and bubble up so the proxy surfaces a distinct 503 envelope
      // WITHOUT writing more cooldown KV entries (themselves more subrequests).
      if (err instanceof WorkerSubrequestExhaustedError) {
        attempts.push({ model, vendor: vendorId, status: 0, error: err.message, durationMs, kind: 'network' });
        throw err;
      }
      // Caller cancelled mid-run — stop the cascade (don't fail over and spend more).
      if (err instanceof RequestAbortedError) {
        attempts.push({ model, vendor: vendorId, status: 0, error: err.message, durationMs, kind: 'aborted' });
        throw err;
      }
      // Schema-too-complex: the upstream rejected the json_schema as too complex
      // for ITS constrained-decoding engine. A different vendor may accept the
      // same schema, so CASCADE — but normalize to the 422 request-error class
      // (so it writes NO cooldown; the model is healthy) and tag `kind: 'schema'`
      // + the real upstream status. If EVERY candidate rejects it, the proxy
      // surfaces a terminal `schema_too_complex` 4xx instead of a 429.
      if (err instanceof VendorSchemaError) {
        accounts.recordFailed({
          model, vendor: vendorId, status: 422, error: err.message, durationMs,
          kind: 'schema', reason: SCHEMA_TOO_COMPLEX_REASON, upstreamStatus: err.status,
          ...diagnosticOf(err),
        });
        reportCaughtError(err, { source: "application/llm/vendors/registry.ts", operation: "dispatchInternal", level: 'warning', context: { logMessage: `[vendors] ${cfg.logTag}${vendorId}/${model} rejected json_schema as too complex (upstream ${err.status}); trying next vendor (${attempts.length}/${modelChain.length})` } });
        continue;
      }
      if (err instanceof VendorRetryableError) {
        accounts.recordFailed({ model, vendor: vendorId, status: err.status, error: err.message, durationMs, kind: kindForStatus(err.status, err.message), ...diagnosticOf(err) });
        reportCaughtError(err, { source: "application/llm/vendors/registry.ts", operation: "dispatchInternal", level: 'warning', context: { logMessage: `[vendors] ${cfg.logTag}${vendorId}/${model} returned ${err.status}; trying next in chain (${attempts.length}/${modelChain.length} failed)` } });
        continue;
      }
      // Request-error (400/422) VendorFatalError: the payload is bad for THIS
      // vendor, but vendors differ on schema dialects — one may reject a tool/
      // json-schema another accepts. Advance the cascade instead of bubbling out
      // [1488]; if EVERY candidate request-errors, CascadeExhaustedError carries
      // these attempts and the proxy's exhaustedResponse surfaces a real 4xx (not
      // a misleading 429). recordFailure no-ops request_error, so no model cools.
      if (err instanceof VendorFatalError && (err.status === 400 || err.status === 422)) {
        accounts.recordFailed({ model, vendor: vendorId, status: err.status, error: err.message, durationMs, kind: kindForStatus(err.status, err.message), ...diagnosticOf(err) });
        reportCaughtError(err, { source: "application/llm/vendors/registry.ts", operation: "dispatchInternal", level: 'warning', context: { logMessage: `[vendors] ${cfg.logTag}${vendorId}/${model} returned ${err.status} (request error); trying next vendor (${attempts.length}/${modelChain.length})` } });
        continue;
      }
      throw err; // other VendorFatalError (or anything else) — bubble up
    }
  }

  // EVERY candidate was refused for the input it cannot read: that is a request the
  // caller must change (pin a vision model / drop the image), not an exhausted cascade —
  // a strict pin otherwise surfaced as a 429 that invites a doomed retry.
  if (attempts.length === 0 && skippedNoVision.length === modelChain.length) {
    const first = resolveVendorAndModel(modelChain[0]!);
    throw new ModelInputUnsupportedError(first.vendorId, [...new Set(modelChain)]);
  }
  throw new CascadeExhaustedError(cfg.kind, attempts, skippedNoKey, skippedNoStream, skippedCooled, skippedNoEgress, skippedNoVision, accounts.skipped);
}

/** Walk a model chain non-streaming. Throws if every model in the chain fails. */
export function dispatchVendor(params: DispatchParams): Promise<DispatchResult> {
  return dispatchInternal<VendorCallResult>(params, {
    kind: 'json',
    fnName: 'dispatchVendor',
    logTag: '',
    supports: () => true, // every vendor implements the non-streaming `call`
    invoke: (mod, p) => mod.call(p),
    // Empty-but-200 detection. Some free-tier upstreams accept a request, burn
    // 10–20s, then return `choices[0].message.content === ""` with no error
    // code. Treat as retryable so the cascade advances and the model gets cooled
    // via the `embedded` classification (5 min).
    validate: (result, vendorId, vendorModel) => {
      if (isEmptyChatResponse(result)) {
        throw new VendorRetryableError(
          vendorId,
          vendorModel,
          502,
          `embedded:empty: upstream returned 200 OK with no content for ${vendorId}/${vendorModel}`,
        );
      }
    },
  });
}

/**
 * Walk a model chain in streaming mode. Skips vendors that don't implement
 * `callStream` (e.g. Ollama). Throws if every streaming-capable model fails.
 */
export function dispatchVendorStream(params: DispatchParams): Promise<StreamDispatchResult> {
  return dispatchInternal<VendorStreamResult>(params, {
    kind: 'stream',
    fnName: 'dispatchVendorStream',
    logTag: 'stream ',
    supports: (mod) => !!mod.callStream,
    invoke: (mod, p) => mod.callStream!(p),
  });
}
