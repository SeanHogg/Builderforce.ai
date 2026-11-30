import { describe, expect, it } from "vitest";
import { blockedReason, notRunningStatus, scheduleStatus, type ScheduleFacts } from "./reviewScheduleStatus";

const facts = (over: Partial<ScheduleFacts> = {}): ScheduleFacts => ({
  keep: "night", trusted: true, rootOpen: true, noRepository: false, armed: "night", nextNightAt: 1_000, last: undefined, ...over,
});

describe("blockedReason", () => {
  it("names what stops a choice, in the order a person can act on", () => {
    expect(blockedReason(facts({ trusted: false, rootOpen: false, keep: "commit", noRepository: true }))).toBe("untrusted");
    expect(blockedReason(facts({ rootOpen: false, keep: "commit", noRepository: true }))).toBe("root-not-open");
    expect(blockedReason(facts({ keep: "commit", noRepository: true }))).toBe("no-repository");
  });

  it("is nothing for ask (nothing to arm), a night choice in no repository, or a working choice", () => {
    expect(blockedReason(facts({ keep: "ask", trusted: false }))).toBeUndefined();
    expect(blockedReason(facts({ keep: "night", noRepository: true }))).toBeUndefined();
    expect(blockedReason(facts())).toBeUndefined();
  });
});

describe("scheduleStatus", () => {
  it("an armed night choice carries its next time", () => {
    expect(scheduleStatus(facts())).toEqual({ keep: "night", armed: "night", nextAt: 1_000 });
  });

  it("a blocked choice is never armed, has no next time, and says why", () => {
    expect(scheduleStatus(facts({ trusted: false }))).toEqual({ keep: "night", armed: "none", blocked: "untrusted" });
  });

  it("a commit choice in no repository carries noRepository and the blocked reason", () => {
    expect(scheduleStatus(facts({ keep: "commit", armed: "commit", noRepository: true, nextNightAt: undefined })))
      .toEqual({ keep: "commit", noRepository: true, armed: "none", blocked: "no-repository" });
  });

  it("carries the last automatic review with its run end", () => {
    const last = { at: 7, kind: "commit" as const, outcome: "started" as const, runOutcome: "failed" as const };
    expect(scheduleStatus(facts({ keep: "commit", armed: "commit", last })).last).toEqual(last);
  });

  it("the not-running answer is the choice, unarmed, with its reason", () => {
    expect(notRunningStatus("ask")).toEqual({ keep: "ask", blocked: "not-running", armed: "none" });
  });
});
