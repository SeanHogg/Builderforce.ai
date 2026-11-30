import { beforeEach, describe, expect, it } from "vitest";
import { clearJournal, journalTail } from "../knowledgeJournal";
import { createScheduleRecorder, storedText } from "./reviewScheduleDiagnostics";

beforeEach(() => clearJournal());

describe("storedText", () => {
  it("is none for nothing, the text for a string and JSON for anything else", () => {
    expect(storedText(undefined)).toBe("none");
    expect(storedText("commit")).toBe("commit");
    expect(storedText(3)).toBe("3");
    expect(storedText({ a: 1 })).toBe('{"a":1}');
  });
});

describe("createScheduleRecorder", () => {
  it("keeps the last save and the last trigger per root, and journals each", () => {
    const r = createScheduleRecorder(() => 42);
    r.set("a", "commit");
    r.trigger("a", "commit", "started");
    r.trigger("a", "night", "skipped-late", "x y");
    expect(r.lastSet("a")).toEqual({ keep: "commit", at: 42 });
    expect(r.lastTrigger("a")).toEqual({ at: 42, kind: "night", outcome: "skipped-late", error: "x y" });
    expect(r.lastSet("b")).toBeUndefined();
    const lines = journalTail(10);
    expect(lines[0]).toContain("schedule: event=set rootId=a keep=commit");
    expect(lines[2]).toContain('event=trigger rootId=a kind=night outcome=skipped-late error="x y"');
  });

  it("records how the started review ended, on the trigger that started it only", () => {
    const r = createScheduleRecorder(() => 1);
    r.trigger("a", "commit", "started");
    r.runEnded("a", "night", "done"); // another kind: not this trigger's run
    expect(r.lastTrigger("a")).toEqual({ at: 1, kind: "commit", outcome: "started" });
    r.runEnded("a", "commit", "done");
    expect(r.lastTrigger("a")).toEqual({ at: 1, kind: "commit", outcome: "started", runOutcome: "done" });
    expect(r.lastAutomatic("a")).toEqual({ at: 1, kind: "commit", outcome: "started", runOutcome: "done" });
    r.trigger("a", "commit", "skipped-no-files");
    r.runEnded("a", "commit", "failed"); // the record is no longer a started one
    expect(r.lastTrigger("a")).toEqual({ at: 1, kind: "commit", outcome: "skipped-no-files" });
  });

  it("the last automatic review ignores a watcher event that moved nothing; the last trigger does not", () => {
    const r = createScheduleRecorder(() => 5);
    r.trigger("a", "commit", "started");
    r.trigger("a", "commit", "skipped-no-change");
    expect(r.lastTrigger("a")).toMatchObject({ outcome: "skipped-no-change" });
    expect(r.lastAutomatic("a")).toMatchObject({ outcome: "started" });
  });
});
