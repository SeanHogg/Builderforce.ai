/** Finish a traversal that can also be run in cooperative slices. */
export function consumeSteps<T>(steps: Generator<void, T>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** The host supplies its own time-budgeted yield between units of work. */
export async function consumeStepsAsync<T>(steps: Generator<void, T>, pause: () => Promise<void>): Promise<T> {
  let step = steps.next();
  while (!step.done) {
    await pause();
    step = steps.next();
  }
  return step.value;
}
