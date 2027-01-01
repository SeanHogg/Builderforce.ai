/**
 * ONE time-budgeted yield for long synchronous-feeling loops (journal decode, file read, folds, symbol parsing, snapshot
 * encoding, the duplicates measurement): the loop calls the returned `pause()` as often as it likes (per frame, per file, per
 * chunk) and it gives the thread back to the event loop only when a SLICE of `budgetMs` of work has passed since the last time
 * it did. A loop of 1,400 frames therefore yields a handful of times, never blocking the host for more than about one budget,
 * instead of queueing behind every other task 1,400 times (each lap is a full turn of the event loop, and a busy extension host
 * makes each lap long).
 *
 * `@builderforce/code/schedule` — reuse it, do not write a second one (`@builderforce/agent-tools/time-budgeted-yield`
 * re-exports it). It also owns the ONE event-loop lap, {@link yieldToEventLoop}: every loop that hands the thread back uses it,
 * never a hand-rolled `new Promise(...)`. Pure of host APIs and Worker-safe: the immediate is looked up on `globalThis` (a
 * runtime without it, a web host or a Cloudflare Worker, declares no such global and gets a 0 ms timer instead).
 */

/** Work done between two yields (about the longest the host may be blocked at a time). */
export const YIELD_BUDGET_MS = 40;

export interface TimeBudgetedYieldOptions {
  budgetMs?: number;
  now?: () => number;
  /** What a real yield does: default, one lap of the event loop ({@link yieldToEventLoop}). */
  yieldNow?: () => Promise<void>;
}

/** The runtime's immediate where it has one (Node); looked up per call so a test can stub or delete it. */
const immediateOf = (): ((cb: () => void) => unknown) | undefined =>
  (globalThis as { setImmediate?: (cb: () => void) => unknown }).setImmediate;

/** ONE lap of the event loop: timers, I/O and input get a turn. The runtime's immediate, else a 0 ms timer. */
export const yieldToEventLoop = (): Promise<void> => new Promise<void>((resolve) => {
  const immediate = immediateOf();
  if (typeof immediate === 'function') immediate(resolve);
  else setTimeout(resolve, 0);
});

interface Port {
  onmessage: (() => void) | null;
  postMessage(message: unknown): void;
  close(): void;
}

/** The runtime's message channel where it has one; looked up per call, as the immediate is. */
const channelOf = (): (new () => { port1: Port; port2: Port }) | undefined =>
  (globalThis as unknown as { MessageChannel?: new () => { port1: Port; port2: Port } }).MessageChannel;

/**
 * The same lap for work a person waits for in a page (`yieldNow`): a browser holds each timer of a hidden tab back for a second or
 * more, but not a message. So where there is no immediate the lap is one message to itself; without either it is the ordinary lap.
 */
export function yieldUnthrottled(): Promise<void> {
  const Channel = channelOf();
  if (typeof immediateOf() === 'function' || !Channel) return yieldToEventLoop();
  return new Promise<void>((resolve) => {
    const { port1, port2 } = new Channel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/**
 * The same slice as a `{ due, pause }` budget (the shape memory's `CooperativeBudget` takes): `due()` is one clock read, so a
 * loop can ask it after every item and `await pause()` only when it says so — no promise per item. `pause()` itself still
 * yields only when due, so calling it unasked is harmless.
 */
export interface TimeBudget {
  due(): boolean;
  pause(): Promise<void>;
}

export function createTimeBudget(options: TimeBudgetedYieldOptions = {}): TimeBudget {
  const budgetMs = options.budgetMs ?? YIELD_BUDGET_MS;
  const now = options.now ?? Date.now;
  const yieldNow = options.yieldNow ?? yieldToEventLoop;
  let sliceStart = now();
  const due = (): boolean => now() - sliceStart >= budgetMs;
  return {
    due,
    pause: async () => {
      if (!due()) return;
      await yieldNow();
      sliceStart = now();
    },
  };
}

export function createTimeBudgetedYield(options: TimeBudgetedYieldOptions = {}): () => Promise<void> {
  return createTimeBudget(options).pause;
}
