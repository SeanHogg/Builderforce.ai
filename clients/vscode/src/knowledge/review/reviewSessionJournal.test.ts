import { beforeEach, describe, expect, it } from "vitest";
import { clearJournal, journalTail } from "../knowledgeJournal";
import { journalReview } from "./reviewSessionJournal";

const plan = { rootId: "r", files: 7, byPack: {}, unchanged: 4, changed: ["a", "b", "c"], removed: ["x"], skipped: [], estimatedModelCalls: 0 };

beforeEach(() => clearJournal());

describe("journalReview", () => {
  it("journals the plan a review starts on", () => {
    journalReview({ reviewId: "review-1", rootId: "r", force: false, plan });
    expect(journalTail(5)[0]).toMatch(/review-start: reviewId=review-1 rootId=r force=false files=7 changed=3 removed=1 unchanged=4$/);
  });

  it("journals how a stopped run ended, with the phase at the press and the wait after it", () => {
    let t = 1_000;
    const trail = journalReview({ reviewId: "review-1", rootId: "r", force: true, plan }, () => t);
    t = 3_000;
    trail.stopped("analyse");
    t = 3_500;
    trail.stopped("later"); // the first press counts
    t = 4_000;
    trail.end("stopped");
    expect(journalTail(5)[1]).toMatch(/review-end: reviewId=review-1 rootId=r outcome=stopped durationMs=3000 phaseAtStop=analyse msFromStopToEnd=1000$/);
  });

  it("a run that was never stopped journals no stop fields; a failure carries its error", () => {
    const trail = journalReview({ reviewId: "review-2", rootId: "r", force: false, plan });
    trail.end("failed", "boom");
    const end = journalTail(5)[1]!;
    expect(end).toContain("outcome=failed");
    expect(end).toContain("error=boom");
    expect(end).not.toContain("phaseAtStop");
  });

  it("a hand-built plan without counts is read as 0", () => {
    journalReview({ reviewId: "review-3", rootId: "r", force: false, plan: undefined });
    expect(journalTail(5)[0]).toContain("files=0 changed=0 removed=0 unchanged=0");
  });
});
