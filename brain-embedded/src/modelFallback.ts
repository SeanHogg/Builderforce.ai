/**
 * THE hand-off from the routing step to a host's UI when Hybrid's pick failed and the
 * turn was answered with Auto (`createHostModelStream`'s `onFallback`). The stream runs
 * where the host builds it (a config module, the extension host, Rovr's worker), not
 * inside the component that shows the notice, so the event crosses through a channel:
 * the stream's `onFallback` is the channel's `report`, and the surface subscribes.
 *
 * One channel per host; it keeps the latest event until dismissed, so a notice raised
 * before the surface mounted is still shown.
 */
import type { ModelFallbackEvent } from './hostModelStream';
import { modelFailoverStep } from './failoverPolicy';
import { noteRunStep } from './runStore/runNote';

export interface ModelFallbackChannel {
  /** Pass as `createHostModelStream({ onFallback })`. */
  report: (event: ModelFallbackEvent) => void;
  /** Called on every report and on `clear`. */
  subscribe: (listener: () => void) => () => void;
  /** The latest undismissed event, or null. */
  latest: () => ModelFallbackEvent | null;
  /** Dismiss the notice. */
  clear: () => void;
}

/**
 * A model move the person is NOT told about (`notify: false`, PRD 51 D3 — the gateway
 * pool's own failover): it lands on the run's trace as a `loop.model_failover` step, so
 * diagnostics show it. The key is the call's `conversationKey` — the run's chat id, which is
 * the run key on the web chat and in the editor; a call without one is reported through
 * `report` (a warning line), never skipped.
 */
export function recordSilentFailover(event: ModelFallbackEvent, report: (line: string) => void = console.warn): void {
  // A call that names no conversation has no run to write to: the move is REPORTED, never dropped.
  if (event.conversationKey === undefined) {
    report(`Model failover not recorded on a run (no conversation key): ${modelFailoverStep(event).result}`);
    return;
  }
  noteRunStep(event.conversationKey, modelFailoverStep(event));
}

export function createModelFallbackChannel(opts: { recordSilent?: (event: ModelFallbackEvent) => void } = {}): ModelFallbackChannel {
  let current: ModelFallbackEvent | null = null;
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of [...listeners]) listener(); };
  const recordSilent = opts.recordSilent ?? recordSilentFailover;
  return {
    report: (event) => {
      // Never shown: only recorded.
      if (event.notify === false) { recordSilent(event); return; }
      current = event;
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    latest: () => current,
    clear: () => {
      if (current === null) return;
      current = null;
      notify();
    },
  };
}

/** The notice's one line: the host's localized template with its `{model}` token filled
 *  (and `{to}`, for a `PIN_REMAPPED` event). */
export function modelFallbackText(template: string, event: Pick<ModelFallbackEvent, 'from' | 'to'>): string {
  return template.replace('{model}', event.from).replace('{to}', event.to ?? '');
}

/** English default — every host passes its own localized template. */
export const DEFAULT_MODEL_FALLBACK_TEMPLATE = 'Your pick {model} failed; answered with Auto.';

/** English default for a `FAILED_OVER` event (the person's own failover list answered) — hosts pass a localized one. */
export const DEFAULT_MODEL_FAILOVER_TEMPLATE = 'Your pick {model} failed; answered with {to}.';

/** English default for a `PIN_REMAPPED` event (not a failure) — hosts pass a localized one. */
export const DEFAULT_MODEL_REMAPPED_TEMPLATE = 'Your pick {model} is not available in this browser; used {to} instead.';
