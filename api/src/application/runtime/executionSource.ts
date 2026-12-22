/** Pin the pre-write tree once per run, including concurrent first reads.
 * undefined = no authorized access yet, null = lookup attempted but unavailable. */
export function executionSource(previous: string | null | undefined, lookup: () => Promise<string | null>) {
  let current = previous;
  let pending: Promise<void> | undefined;
  return {
    get value() { return current; },
    async capture() {
      if (current !== undefined) return;
      pending ??= lookup().then(ref => { current = ref; });
      await pending;
    },
  };
}
