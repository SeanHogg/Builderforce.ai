/**
 * Opening a `BfiEngine` within a time limit: THE one `create` call of the chat engine
 * (`bfiEngine.ts`) and the embedder (`bfiEmbedder.ts`).
 *
 * A native engine that panics while it opens the GPU device sends no event, so its `create`
 * never settles; both callers hold their queue while they wait, and would hold it for good.
 * Only the opening is limited: loading a model's weights may take minutes.
 *
 * The limit counts AWAKE time. A laptop that sleeps while its GPU opens wakes with one long gap,
 * and a plain timer, overdue by then, would fire before the open had a chance to finish.
 */
import type { LocalBackend } from '@seanhogg/builderforce-local-inference';
import { SettleTimeoutError } from '@seanhogg/builderforce-memory-engine/device';
import { now } from '../execution/clock';
import type { BfiEngineInstance, BfiModule } from './bfiModule';
import { reportPageEngineFailure } from './engineFailure';

/** How long an engine may take to open its device, in awake time. */
export const BFI_ENGINE_CREATE_TIMEOUT_MS = 30_000;
/** How often the waiting time is added up. */
const TICK_MS = 1_000;
/** The most one gap between two ticks counts for: a longer one is a machine that slept. */
const MAX_GAP_MS = 2_000;

/** The clock and the repeating timer a wait is counted with. Tests pass their own. */
export interface AwakeTimer {
  now(): number;
  /** Call `tick` every `everyMs`, until the returned stop is called. */
  start(tick: () => void, everyMs: number): () => void;
}

const realTimer: AwakeTimer = {
  now,
  start(tick, everyMs) {
    const interval = setInterval(tick, everyMs);
    return () => clearInterval(interval);
  },
};

/** The GPU did not open in time. Its message starts `webgpu_unavailable: `, like a lost device's. */
export class GpuOpenTimeoutError extends Error {
  constructor(detail: string) {
    super(`webgpu_unavailable: ${detail}`);
    this.name = 'GpuOpenTimeoutError';
  }
}

/** End `engine` and free its model: a native one by `dispose`, a wasm one by `unload`. A refusal is reported. */
export function freeBfiEngine(engine: Pick<BfiEngineInstance, 'dispose' | 'unload'>): void {
  try {
    if (engine.dispose) engine.dispose();
    else engine.unload();
  } catch (e) {
    reportPageEngineFailure('bfi', 'unload', e);
  }
}

/** `work`, or a `SettleTimeoutError` once it has been waited for `limitMs` of awake time. */
async function withinAwakeTime<T>(work: Promise<T>, limitMs: number, what: string, timer: AwakeTimer): Promise<T> {
  let stop = (): void => undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    let waited = 0;
    let last = timer.now();
    stop = timer.start(() => {
      const at = timer.now();
      waited += Math.min(Math.max(at - last, 0), MAX_GAP_MS);
      last = at;
      if (waited >= limitMs) reject(new SettleTimeoutError(what, limitMs));
    }, Math.min(TICK_MS, limitMs));
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    stop();
  }
}

/**
 * A new engine on `backend`, or a rejection after `timeoutMs`: a {@link GpuOpenTimeoutError} on
 * the GPU, which the caller does not try again, else the time-out itself. An engine that opens
 * after that is freed, since nobody holds it, and a late refusal is reported.
 */
export async function createWithinLimit(
  module: BfiModule,
  backend: LocalBackend,
  timeoutMs = BFI_ENGINE_CREATE_TIMEOUT_MS,
  timer: AwakeTimer = realTimer,
): Promise<BfiEngineInstance> {
  const creating = module.BfiEngine.create({ backend });
  try {
    return await withinAwakeTime(creating, timeoutMs, `BfiEngine.create (${backend})`, timer);
  } catch (e) {
    if (!(e instanceof SettleTimeoutError)) throw e;
    void creating.then(freeBfiEngine, (late: unknown) => reportPageEngineFailure('bfi', 'load', late));
    throw backend === 'webgpu' ? new GpuOpenTimeoutError(e.message) : e;
  }
}
