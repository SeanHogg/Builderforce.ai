import { betweenTurnsActivity, toolActivity, type BrainRunActivity } from '@seanhogg/builderforce-brain-embedded';

/**
 * The canvas turn's LIVE activity, in the Brain's own vocabulary.
 *
 * A chat run advances its run cell's `activity` as it goes (`thinking` per completion, a tool
 * phase per call, `between-turns` after a result — `runStore/turnStream.ts` / `callRunner.ts`).
 * The canvas runs through the engine run store, which opens the cell as `starting` and never
 * moves it, so the dock read "Starting…" for the whole six minutes of a build. The canvas ports
 * call this at the three moments they already own (a completion opens, a tool is dispatched, a
 * tool returns), and the values come from the same `runActivity` helpers the chat uses — there
 * is no second activity vocabulary.
 */
export interface CanvasActivityPublisher {
  /** A model completion is opening — the next loop step. */
  modelStarted(): void;
  /** A tool call is being dispatched. */
  toolStarted(name: string, args: unknown): void;
  /** The tool returned: the next turn is being prepared. */
  toolSettled(): void;
}

/** What the publisher needs of a run's options (`CanvasAiOptions.onActivity`). */
export interface CanvasActivitySink {
  onActivity?: (next: BrainRunActivity | null) => void;
}

const publishers = new WeakMap<object, CanvasActivityPublisher>();

/**
 * The ONE publisher of a run's options — the model port and the tool port of one turn share its
 * step counter, so a tool's activity carries the loop step of the completion that asked for it.
 */
export function canvasActivity(options: CanvasActivitySink): CanvasActivityPublisher {
  const held = publishers.get(options);
  if (held) return held;
  let step = 0;
  const publish = (next: BrainRunActivity): void => options.onActivity?.(next);
  const publisher: CanvasActivityPublisher = {
    modelStarted: () => {
      step += 1;
      publish({ phase: 'thinking', startedAt: Date.now(), step });
    },
    toolStarted: (name, args) => publish(toolActivity(name, args, step, Date.now())),
    toolSettled: () => publish(betweenTurnsActivity(step, Date.now())),
  };
  publishers.set(options, publisher);
  return publisher;
}
