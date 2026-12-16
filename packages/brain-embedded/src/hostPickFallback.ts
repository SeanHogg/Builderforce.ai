/**
 * Hybrid's pick fallback — when a failed pick may hand the turn to Auto, and the one
 * pick-first runner that does it. Split out of `hostModelStream.ts` (the routing step);
 * the host is told through {@link ModelFallbackEvent} so a fallback is never silent.
 */

import { BrainRequestError, markFailoverDisabled } from './chatError';
import { StreamInterruptedError, TransportError } from './streamErrors';
import type { StreamChatResult, StreamHandlers } from './streamChatCompletion';
import type { FailoverPolicy } from './failoverPolicy';

/** What `HostModelStreamInput.onFallback` is told: the pick that failed, and why. */
export interface ModelFallbackEvent {
  /** The picked model ref (`local/…` or a gateway id). */
  from: string;
  /** The failure's message — for a log line; the notice names only the model. */
  reason: string;
  /**
   * Set when this is NOT a failure: `PIN_REMAPPED` — a built-in-model pin named another
   * vendor's model and runs on this browser's (`to`). Absent = a failed pick (above).
   */
  code?: 'PIN_REMAPPED' | 'FAILED_OVER';
  /** The model that answers instead, for `PIN_REMAPPED` and `FAILED_OVER`. */
  to?: string;
  /**
   * Whether the person is told (the one-line notice). `false` = the gateway pool's own
   * failover (PRD 51 D3): recorded in the trace and diagnostics, never shown. Absent = shown.
   */
  notify?: boolean;
  /** The conversation the call belonged to (`StreamChatOptions.conversationKey`), so a silent move can be recorded on its run. */
  conversationKey?: number | string;
}

/**
 * Whether a failed pick may fall back to Auto: TRANSPORT-CLASS failures only — nothing the
 * person could fix by acting on the error.
 *
 *  - a local pick's engine failing (any error from this device's runtime);
 *  - the gateway unreachable (`TransportError` — the connection never opened);
 *  - a timeout before any output (`StreamInterruptedError`, which `pickThenAuto` only
 *    sees uncommitted);
 *  - a 5xx from the gateway.
 *
 * Everything else is TERMINAL — a 401 (sign in again), 402 / plan limit (upgrade), 403, a
 * BYO-key error, any other 4xx — so the shared remedy banner offers the fix instead of a
 * different model quietly answering.
 */
export function isFallbackFailure(err: unknown, local: boolean): boolean {
  // This device's engine failing is never something a remedy fixes — the shim may answer
  // it as a 4xx (a model not downloaded, an oversized prompt), so `local` decides first.
  if (local) return true;
  if (err instanceof BrainRequestError) return err.status >= 500;
  return err instanceof TransportError || err instanceof StreamInterruptedError;
}

/**
 * Hybrid's pick-first rule: run the pick; if it fails before the person saw anything (no
 * text, no tool call), the turn was not stopped and the failure is transport-class
 * ({@link isFallbackFailure}), fall back to Auto and tell the host. Once it streamed, the
 * pick owns the turn — a fallback would answer twice.
 */
export async function pickThenAuto(
  pinned: (handlers: StreamHandlers) => Promise<StreamChatResult>,
  fallback: () => Promise<StreamChatResult>,
  handlers: StreamHandlers,
  signal: AbortSignal | undefined,
  pick: {
    from: string;
    local: boolean;
    onFallback?: (event: ModelFallbackEvent) => void;
    /** The funding policy for the pick (`resolveFailoverPolicy`); absent = today's rule (fall back to Auto, shown). */
    policy?: FailoverPolicy;
    /** Runs the call on one named model (the `auto-select` candidates). */
    viaModel?: (model: string, handlers: StreamHandlers) => Promise<StreamChatResult>;
    conversationKey?: number | string;
  },
): Promise<StreamChatResult> {
  let committed = false;
  const watched: StreamHandlers = {
    ...handlers,
    onTextDelta: (delta) => {
      committed = true;
      handlers.onTextDelta?.(delta);
    },
    onToolCallDelta: (index, partial) => {
      committed = true;
      handlers.onToolCallDelta?.(index, partial);
    },
  };
  try {
    return await pinned(watched);
  } catch (err) {
    if (committed || signal?.aborted || !isFallbackFailure(err, pick.local)) throw err;
    const reason = err instanceof Error ? err.message : String(err);
    const key = pick.conversationKey !== undefined ? { conversationKey: pick.conversationKey } : {};
    // A device pick is not a funded model: the policy never applies to it.
    const policy = pick.local ? undefined : pick.policy;
    // The turn stops with the remedy banner: no other model answers silently.
    // Marked so it reads like the gateway's FAILOVER_DISABLED refusal: the same remedy banner either way.
    // An unverified `none` (the model surface was unreadable) stops the turn with the plain error: failover was not "off".
    if (policy?.mode === 'none') throw policy.unverified ? err : markFailoverDisabled(err);
    if (policy?.mode === 'auto-select') {
      const via = pick.viaModel;
      let last: unknown = err;
      for (const to of via ? policy.candidates : []) {
        if (to === pick.from) continue;
        try {
          const result = await via!(to, watched);
          pick.onFallback?.({ from: pick.from, to, reason, code: 'FAILED_OVER', notify: policy.notify, ...key });
          return result;
        } catch (next) {
          if (committed || signal?.aborted || !isFallbackFailure(next, false)) throw next;
          last = next;
        }
      }
      throw last;
    }
    pick.onFallback?.({ from: pick.from, reason, ...(policy ? { notify: policy.notify } : {}), ...key });
    return fallback();
  }
}
