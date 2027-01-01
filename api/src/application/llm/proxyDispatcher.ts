/**
 * Vendor DISPATCH for the gateway — one candidate chain in, one `ProxyResult` out.
 *
 * Split out of `LlmProxyService.ts`. Owns the JSON path with its `response_format`
 * conformance retry, the streaming path and the credited-key backstop. Two collaborators
 * carry the rest, carved out of this file:
 *   • `dispatchCallParams`      — request shaping (tool-name sanitizing, param lifting,
 *                                 reasoning intent, timeout precedence)
 *   • `dispatchAttemptEffects`  — the per-attempt side effects every path shares: cooldown
 *                                 writes, vendor-health streaks, the mid-cascade re-check
 *
 * What it deliberately does NOT own: which chain to walk (`proxySeed`), who funded
 * the call (`ProxyFunding`), and how failures are worded (`proxyEnvelopes`).
 */

import {
  CascadeExhaustedError,
  vendorForModel,
  vendorRequiresLocalEgress,
  dispatchVendor,
  dispatchVendorStream,
  WorkerSubrequestExhaustedError,
  RequestAbortedError,
  VendorFatalError, vendorOutputCeiling,
  type VendorEnv,
} from './vendors';
import { checkResponseFormatConformance } from './responseFormat';
import { restoreResponseToolNames, restoreStreamToolNames } from './toolNameSanitizer';
import { resetByoCooldown } from './byoCooldown';
import { FREE_MODEL_POOL, PREMIUM_VENDOR_CALL_TIMEOUT_MS } from './modelPool';
import { attemptsToFailovers, fatalErrorAttempt, isRequestErrorStatus } from './proxyFailover';
import { exhaustedResponse, requestErrorResponse, subrequestExhaustedResponse } from './proxyEnvelopes';
import { toLlmUsage, type ChatCompletionRequest, type FailoverEvent, type ProxyResult } from './proxyTypes';
import type { ProxyConfig } from './proxyConfig';
import type { ProxyFunding } from './proxyFunding';
import { DispatchAttemptEffects } from './dispatchAttemptEffects';
import { buildDispatchCallParams, type DispatchOverrides } from './dispatchCallParams';

export class ProxyDispatcher {
  private readonly cfg: ProxyConfig;
  private readonly funding: ProxyFunding;
  private readonly effects: DispatchAttemptEffects;

  constructor(cfg: ProxyConfig, funding: ProxyFunding) {
    this.cfg = cfg;
    this.funding = funding;
    this.effects = new DispatchAttemptEffects(cfg, funding);
  }

  /**
   * Guaranteed paid backstop — see `GUARANTEED_BACKSTOP_MODEL`. Dispatched only
   * after the primary cascade has failed (or every candidate was cooled). Forces
   * the credited key + the extended premium timeout so one low-variance paid
   * model can answer even on the free plan with a saturated free pool.
   *
   * Returns the successful `ProxyResult`, or `null` when no credited key is bound
   * or the backstop itself fails — the caller then surfaces the original failure.
   */
  async dispatchBackstop(
    body: ChatCompletionRequest,
    requestHeaders?: Record<string, string>,
  ): Promise<ProxyResult | null> {
    if (this.cfg.operatorFreeOnly || this.funding.byoStrict) return null;
    const creditedEnv = this.funding.creditedVendorEnv();
    if (!creditedEnv.OPENROUTER_API_KEY) return null; // no paid key to fall back to
    const result = await this.dispatch([...this.cfg.backstopModels], body, requestHeaders, {
      vendorEnv: creditedEnv,
      timeoutMs: PREMIUM_VENDOR_CALL_TIMEOUT_MS,
    });
    return result.response.status < 400 ? result : null;
  }

  async dispatch(
    candidates: string[],
    body: ChatCompletionRequest,
    requestHeaders?: Record<string, string>,
    overrides?: DispatchOverrides,
  ): Promise<ProxyResult> {
    // Re-check every dispatch, including recovery chains. Routing hints cannot
    // widen the catalog allowlist or restore a paid or owner-supplied candidate.
    if (this.cfg.operatorFreeOnly) {
      candidates = candidates.filter((id) => FREE_MODEL_POOL.includes(id)
        && this.cfg.modelPool.includes(id) && !vendorRequiresLocalEgress(vendorForModel(id))
        && !this.funding.isOwnerServedModel(id));
      if (!candidates.length) return exhaustedResponse(this.cfg.modelPool[0], candidates, 0);
    }
    const { sanitizedBody, callParams, vendorEnv, retryAfterByModel } =
      await buildDispatchCallParams(this.cfg, this.funding, this.effects, body, overrides);

    const result = await (sanitizedBody.stream
      ? this.dispatchStream(candidates, callParams, vendorEnv, retryAfterByModel, requestHeaders)
      : this.dispatchJson(candidates, callParams, vendorEnv, sanitizedBody, retryAfterByModel));
    // The ceiling the answering vendor was actually held to (none for one that omits it), named to the client
    // (`proxyFinalize.ts`, `chatCompletionResponse.ts`): a turn that reached it was cut off whatever its finish reason says.
    return Object.assign(result, { maxTokens: vendorOutputCeiling(result.resolvedVendor, callParams.maxTokens) });
  }

  /**
   * Non-streaming dispatch with optional `response_format` conformance retry.
   *
   * When the request asks for `json_object` or `json_schema` output, the
   * gateway parses the assistant message after each successful vendor call.
   * If parsing fails (or, for strict `json_schema`, the document is missing
   * a required field) the gateway advances past the model that just answered
   * and re-dispatches on the remaining suffix. The total non-conforming
   * round-trips are surfaced via `_builderforce.schemaRetries`.
   */
  private async dispatchJson(
    candidates: string[],
    callParams: Omit<Parameters<typeof dispatchVendor>[0], 'env' | 'modelChain'>,
    vendorEnv: VendorEnv,
    body: ChatCompletionRequest,
    retryAfterByModel: ReadonlyMap<string, number>,
  ): Promise<ProxyResult> {
    let chain = candidates;
    let totalAttempts = 0;
    const totalFailovers: FailoverEvent[] = [];
    let schemaRetries = 0;
    let lastResult: Awaited<ReturnType<typeof dispatchVendor>> | null = null;

    while (chain.length > 0) {
      let result: Awaited<ReturnType<typeof dispatchVendor>>;
      try {
        result = await dispatchVendor({
          env: vendorEnv,
          modelChain: chain,
          ...callParams,
        });
      } catch (err) {
        // Worker subrequest cap exhausted — every later fetch from this isolate
        // throws the same thing. Surface a distinct 503 envelope and SKIP
        // cooldown writes (each is another subrequest that would compound the
        // problem and may itself throw the same error). The 503 lets the
        // caller distinguish "infrastructure ceiling" from "vendor rate limit"
        // and back off rather than retrying a doomed loop.
        if (err instanceof WorkerSubrequestExhaustedError) {
          return subrequestExhaustedResponse(this.cfg.modelPool[0], candidates, schemaRetries, err);
        }
        // Caller cancelled — propagate so complete() stops immediately instead of
        // firing the paid backstop and spending more tokens on a cancelled run.
        if (err instanceof RequestAbortedError) throw err;
        // A request-error VendorFatalError (400/422) escaping the dispatcher. The
        // cascade itself does NOT stop on one — `dispatchInternal` records it and
        // tries the next candidate (vendors differ on dialects), so an all-400 chain
        // arrives as CascadeExhaustedError and takes the exhaustedResponse path
        // below. This branch is the guard for one that escapes anyway: surface it as
        // a FATAL 4xx carrying the upstream diagnostic — NOT a 429 — and write no
        // cooldown (recordFailure no-ops request_error anyway).
        if (err instanceof VendorFatalError && isRequestErrorStatus(err.status)) {
          const att = fatalErrorAttempt(err, chain);
          return requestErrorResponse([att], att.model, att.vendor, attemptsToFailovers([att]), schemaRetries);
        }
        const errAttempts = err instanceof CascadeExhaustedError ? err.attempts : [];
        await this.effects.applyCooldowns(errAttempts, retryAfterByModel);
        return exhaustedResponse(this.cfg.modelPool[0], candidates, schemaRetries, err, errAttempts);
      }

      await this.effects.applyCooldowns(result.attempts, retryAfterByModel);
      totalAttempts += result.attempts.length;
      totalFailovers.push(...attemptsToFailovers(result.attempts));
      lastResult = result;

      const conformanceErr = checkResponseFormatConformance(body, result.raw);
      if (!conformanceErr) {
        return await this.successJsonResult(result, totalAttempts, totalFailovers, schemaRetries);
      }

      // Non-conforming: advance past the model that just answered.
      schemaRetries++;
      const idx = chain.indexOf(result.modelUsed);
      chain = idx >= 0 ? chain.slice(idx + 1) : [];
    }

    // Chain exhausted with all candidates non-conforming. Return the last
    // body so callers see whatever the most-capable model produced, but
    // surface the retry count so they can detect the conformance failure.
    if (lastResult) {
      return await this.successJsonResult(lastResult, totalAttempts, totalFailovers, schemaRetries);
    }
    return exhaustedResponse(this.cfg.modelPool[0], candidates, schemaRetries);
  }

  private async successJsonResult(
    result: Awaited<ReturnType<typeof dispatchVendor>>,
    totalAttempts: number,
    totalFailovers: FailoverEvent[],
    schemaRetries: number,
  ): Promise<ProxyResult> {
    // The vendor that served this request is demonstrably healthy — clear any 5xx
    // streak so it reclaims its lead position in the BYO seed immediately instead of
    // waiting out the health TTL.
    //
    // AWAITED, matching the streaming path. It used to be `void`, which on Workers
    // means the promise can be cancelled the moment the response is returned: a
    // recovered vendor then kept its seed-order demotion for the full 30-minute
    // health TTL, on the exact request that proved it had recovered. One KV write on
    // the success path is a fair price for a promotion that actually happens.
    await this.effects.clearVendorHealth(result.vendorUsed);
    // A success on the tenant's OWN account clears its tenant-scoped bench AND
    // strike ladder (`byoCooldown.ts`) — the account demonstrably recovered.
    if (this.funding.isOwnerServedModel(result.modelUsed)) {
      await resetByoCooldown(this.cfg.env, this.cfg.tenantId, result.vendorUsed, result.modelUsed);
    }
    // Restore dotted tool names that the request-side sanitizer escaped, so
    // `tool_calls[*].function.name` round-trips to the caller's namespace.
    const restoredRaw = restoreResponseToolNames(result.raw);
    return {
      response: new Response(JSON.stringify(restoredRaw), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
      resolvedModel: result.modelUsed,
      resolvedVendor: result.vendorUsed,
      retries: totalAttempts,
      failovers: totalFailovers,
      outcome: 'success',
      attempts: result.attempts,
      ...(result.usage ? { usage: toLlmUsage(result.usage) } : {}),
      ...(schemaRetries > 0 ? { schemaRetries } : {}),
    };
  }

  private async dispatchStream(
    candidates: string[],
    callParams: Omit<Parameters<typeof dispatchVendorStream>[0], 'env' | 'modelChain'>,
    vendorEnv: VendorEnv,
    retryAfterByModel: ReadonlyMap<string, number>,
    _requestHeaders?: Record<string, string>,
  ): Promise<ProxyResult> {
    try {
      const result = await dispatchVendorStream({
        env: vendorEnv,
        modelChain: candidates,
        ...callParams,
      });
      // AWAITED. Its own doc-comment says a `void` promise on Workers can be aborted
      // when the request lifecycle ends — and the streaming path is exactly where that
      // happens, because the response is returned the moment headers arrive. Left
      // floating, a streaming cascade's cooldowns were the ones most likely to be lost.
      await this.effects.applyCooldowns(result.attempts, retryAfterByModel);
      // Restore dotted tool names in the streamed SSE deltas — symmetric to the
      // non-streaming `restoreResponseToolNames` in successJsonResult. Names can
      // arrive in fragments, so a stateful restorer buffers per tool-call index.
      const restoredBody = result.response.body
        ? restoreStreamToolNames(result.response.body)
        : result.response.body;
      const response = restoredBody && restoredBody !== result.response.body
        ? new Response(restoredBody, {
            status: result.response.status,
            headers: result.response.headers,
          })
        : result.response;
      // Streaming counterpart of the health clear in `successJsonResult` — headers
      // arrived, so this vendor is serving again.
      await this.effects.clearVendorHealth(result.vendorUsed);
      // Streaming counterpart of the tenant-bench reset in `successJsonResult`.
      if (this.funding.isOwnerServedModel(result.modelUsed)) {
        await resetByoCooldown(this.cfg.env, this.cfg.tenantId, result.vendorUsed, result.modelUsed);
      }
      return {
        response,
        resolvedModel: result.modelUsed,
        resolvedVendor: result.vendorUsed,
        retries: result.attempts.length,
        failovers: attemptsToFailovers(result.attempts),
        outcome: 'success',
        attempts: result.attempts,
      };
    } catch (err) {
      if (err instanceof WorkerSubrequestExhaustedError) {
        return subrequestExhaustedResponse(this.cfg.modelPool[0], candidates, 0, err);
      }
      if (err instanceof RequestAbortedError) throw err;
      // Fatal bad-payload (400/422) — surface as a fatal 4xx, not a 429. See the
      // non-streaming dispatchJson branch for rationale.
      if (err instanceof VendorFatalError && isRequestErrorStatus(err.status)) {
        const att = fatalErrorAttempt(err, candidates);
        return requestErrorResponse([att], att.model, att.vendor, attemptsToFailovers([att]), 0);
      }
      const errAttempts = err instanceof CascadeExhaustedError ? err.attempts : [];
      await this.effects.applyCooldowns(errAttempts, retryAfterByModel);
      return exhaustedResponse(this.cfg.modelPool[0], candidates, 0, err, errAttempts);
    }
  }
}
