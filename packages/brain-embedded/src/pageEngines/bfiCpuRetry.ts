/**
 * Moving a model to the CPU when the GPU will not take it: whether that is ours to do, how long it is
 * remembered, and what is said about it. One table for every host, desktop and browser alike.
 *
 * An engine opened with `backend: 'auto'` moves a model by itself, from the build that lists its
 * `weightTypes` on, and says so in `load()`'s `fallback`; having no GPU at all is one such reason, and
 * no problem. It never moves one for a GPU out of memory. `bfiEngine.ts` retries the rest.
 */
import type { LocalBackend, LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import { now } from '../execution/clock';
import { bfiErrorCode, isGpuLoadOutOfMemory } from './bfiErrors';
import { reportPageEngineDecision, reportPageEngineFailure } from './engineFailure';

/** Why an engine opened on `auto` runs a model on the CPU. `code` is a stable word, which a newer
 *  engine may add to; `detail` is for a person. */
export interface BfiLoadFallback {
  code: string;
  detail: string;
}

interface GpuRefusal {
  /** Whether a load that FAILS with this code is ours to try on the CPU: always, only where the engine
   *  does not do it itself, or never (the CPU would fail the same way, or the GPU is what is asked for). */
  retry: 'always' | 'unless_engine_does' | 'never';
  /** What the GPU lacks for this model's file does not come back while this engine lives; anything else may pass. */
  remember: 'for_good' | 'for_a_while';
  /** A model on the CPU for this reason is a failure to report, a decision to log, or nothing to say. */
  say: 'failure' | 'decision' | 'nothing';
}

const GPU_OUT_OF_MEMORY = 'gpu_out_of_memory';

const GPU_REFUSALS: Readonly<Record<string, GpuRefusal>> = {
  unsupported_type: { retry: 'unless_engine_does', remember: 'for_good', say: 'failure' },
  gpu_buffer_limit: { retry: 'unless_engine_does', remember: 'for_good', say: 'failure' },
  [GPU_OUT_OF_MEMORY]: { retry: 'always', remember: 'for_a_while', say: 'failure' },
  // The caller's fit then asks the CPU backend's own list of families, so one it does not load is not tried there.
  unsupported_architecture: { retry: 'unless_engine_does', remember: 'for_good', say: 'failure' },
  adapter_refused: { retry: 'never', remember: 'for_good', say: 'failure' },
  load_failed: { retry: 'never', remember: 'for_good', say: 'failure' },
  gpu_unavailable: { retry: 'never', remember: 'for_a_while', say: 'failure' },
  no_gpu: { retry: 'never', remember: 'for_a_while', say: 'nothing' },
};
/** A code of a later engine: a move like any other, logged with its detail. */
const OTHER: GpuRefusal = { retry: 'never', remember: 'for_a_while', say: 'decision' };

const refusalOf = (code: string): GpuRefusal => (Object.hasOwn(GPU_REFUSALS, code) ? GPU_REFUSALS[code]! : OTHER);

/** The code of a failed load. An engine from before `gpu_out_of_memory` says it in `load_failed`'s words. */
export const gpuFailureCode = (e: unknown): string => (isGpuLoadOutOfMemory(e) ? GPU_OUT_OF_MEMORY : (bfiErrorCode(e) ?? ''));

/** Whether the failed load `e` of an engine opened on `asked` is ours to try on the CPU. Once no
 *  older engine is in use and the page engine opens `auto`, only `retry: 'always'` is left. */
export function cpuRetryIsOurs(e: unknown, asked: LocalBackend | 'auto', device: LocalDeviceSupport): boolean {
  if (asked === 'cpu') return false;
  const { retry } = refusalOf(gpuFailureCode(e));
  const engineDoes = asked === 'auto' && device.backends?.cpu?.weightTypes !== undefined;
  return retry === 'always' || (retry === 'unless_engine_does' && !engineDoes);
}

/** Say that a model runs on the CPU because of `code`, whoever moved it there. */
export function reportCpuMove(code: string, why: string): void {
  const { say } = refusalOf(code);
  if (say === 'nothing') return;
  const line = `${why}; it runs on the CPU`;
  if (say === 'failure') reportPageEngineFailure('bfi', 'load', new Error(line));
  else reportPageEngineDecision('bfi', 'backend', [line]);
}

/** How long a first passing refusal keeps the GPU from being asked again: other programs' memory comes
 *  and goes, and each attempt reloads the weights. */
export const GPU_RETRY_MS = 5 * 60_000;
/** Each refusal in a row doubles the wait, up to this, where the CPU answers meanwhile: a GPU that is simply too
 *  small is soon left alone. A model the CPU cannot take waits {@link GPU_RETRY_MS} each time ({@link createGpuRefusals}). */
export const GPU_RETRY_MAX_MS = 80 * 60_000;

/** The models the GPU did not take, each for as long as its code's row says and this engine lives. */
export function createGpuRefusals(onRefused?: (ref: string) => void, clock: () => number = now) {
  const forGood = new Set<string>();
  const passing = new Map<string, { end: number; wait: number }>();
  const said = new Map<string, string>();
  return {
    forGood: forGood as ReadonlySet<string>,
    /** `ref` was refused with `code`; `message` is what that turn's failure says to the chat, when it has a code the chat words. */
    add(ref: string, code: string, message?: string): void {
      if (message === undefined) said.delete(ref);
      else said.set(ref, message);
      if (refusalOf(code).remember === 'for_a_while') {
        const before = passing.get(ref)?.wait;
        const wait = before === undefined ? GPU_RETRY_MS : Math.min(before * 2, GPU_RETRY_MAX_MS);
        passing.set(ref, { end: clock() + wait, wait });
        return;
      }
      forGood.add(ref);
      onRefused?.(ref);
    },
    /** The CPU cannot take `ref` either: every send is refused until the GPU is asked again, so it is asked after a first wait.
     *  `message` is what the CPU said, when it was tried: that is the later refusals' reason, with the GPU's after it. */
    noCpuFor(ref: string, message?: string): void {
      if (message !== undefined) said.set(ref, said.has(ref) ? `${message}; before that, the GPU: ${said.get(ref)}` : message);
      if (passing.has(ref)) passing.set(ref, { end: clock() + GPU_RETRY_MS, wait: GPU_RETRY_MS });
    },
    /** The GPU loaded `ref`: its next refusal is a first one again. */
    taken(ref: string): void {
      passing.delete(ref);
      said.delete(ref);
    },
    /** What this device's last refusal of `ref` said. */
    messageOf: (ref: string): string | undefined => said.get(ref),
    /** The models refused lately for a reason that may pass. */
    forNow: (): string[] => [...passing].filter(([, { end }]) => clock() < end).map(([ref]) => ref),
  };
}
