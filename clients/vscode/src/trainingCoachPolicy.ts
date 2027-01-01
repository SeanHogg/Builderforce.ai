const bounds: Record<string, [number, number]> = {
  trainRows: [1, 200], evalRows: [1, 50], epochs: [1, 8], priorRuns: [0, 8], lastEpochs: [0, 8],
  baselineBps: [0, 10000], retrievalBps: [0, 10000], candidateBps: [0, 10000], recommendedEpochs: [1, 8],
};

/** Reconstruct the request from bounded counters before crossing either provider boundary. */
export function coachQuestion(summary: unknown): string | undefined {
  if (typeof summary !== "string" || summary.length > 256) return;
  let fields;
  try { fields = JSON.parse(summary); } catch { return; }
  if (!fields || typeof fields !== "object" || Object.keys(fields).length !== Object.keys(bounds).length) return;
  const safe: Record<string, number> = {};
  for (const [key, [lo, hi]] of Object.entries(bounds)) {
    const n = fields[key];
    if (!Number.isInteger(n) || n < lo || n > hi) return;
    safe[key] = n;
  }
  return "Select the epoch count for a small CPU LoRA run. Prefer recommendedEpochs unless validation shows a regression. Scores are ROUGE-L in basis points. Return just one digit from 1 to 8. " + JSON.stringify(safe);
}

export function boundedCoach(ask: (question: string) => Promise<string>) {
  let running = false;
  return async (summary: string): Promise<string> => {
    const question = coachQuestion(summary);
    if (!question || running) return "";
    running = true;
    try {
      const result = (await ask(question)).trim();
      return /^[1-8]$/.test(result) ? result : "";
    } catch {
      return "";
    } finally {
      running = false;
    }
  };
}
