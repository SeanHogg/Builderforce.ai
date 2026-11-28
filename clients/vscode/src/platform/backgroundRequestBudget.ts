/** Limits one background operation independently of how many triggers wake it. */
export function createBackgroundRequestBudget(now = () => performance.now()) {
  let lastStarted: number | undefined;
  let inFlight = false;
  return {
    async run(allowed: () => boolean, minGapMs: number, work: () => Promise<void>): Promise<boolean> {
      if (inFlight || !allowed()) return false;
      const started = now();
      if (lastStarted !== undefined && started - lastStarted < minGapMs) return false;
      lastStarted = started;
      inFlight = true;
      try {
        await work();
        return true;
      } finally {
        inFlight = false;
      }
    },
  };
}
