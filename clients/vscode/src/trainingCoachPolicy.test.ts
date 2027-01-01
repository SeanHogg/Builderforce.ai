import { describe, expect, it, vi } from "vitest";
import { boundedCoach, coachQuestion } from "./trainingCoachPolicy";

const counts = {"trainRows":60,"evalRows":30,"epochs":2,"priorRuns":0,"lastEpochs":0,"baselineBps":0,"retrievalBps":0,"candidateBps":0,"recommendedEpochs":2};

describe("training coach", () => {
  it("sends the same request for reordered summaries and refuses extra fields", () => {
    const normal = coachQuestion(JSON.stringify(counts));
    expect(normal).toContain(JSON.stringify(counts));
    expect(coachQuestion(JSON.stringify(Object.fromEntries(Object.entries(counts).reverse())))).toBe(normal);
    for (const invalid of [{ input: "private" }, { epochs: 0 }, { priorRuns: 9 }, { evalRows: "12" }, { trainRows: 1.5 }]) {
      expect(coachQuestion(JSON.stringify({ ...counts, ...invalid }))).toBeUndefined();
    }
  });
  it("accepts only one choice, without retries or sending malformed summaries", async () => {
    const ask = vi.fn().mockResolvedValueOnce("3\n").mockResolvedValueOnce("3, then 8").mockRejectedValueOnce(Error());
    const coach = boundedCoach(ask);
    expect(await coach("bad")).toBe("");
    expect(await coach(JSON.stringify(counts))).toBe("3");
    expect(await coach(JSON.stringify(counts))).toBe("");
    expect(await coach(JSON.stringify(counts))).toBe("");
    expect(ask).toHaveBeenCalledTimes(3);
  });
});
