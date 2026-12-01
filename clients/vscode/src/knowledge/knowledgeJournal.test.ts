import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearJournal, formatJournalEntry, journal, journalTail, JOURNAL_CAP, useJournalSink } from "./knowledgeJournal";

beforeEach(() => { clearJournal(); useJournalSink(undefined); });

describe("knowledgeJournal", () => {
  it("formats an entry as `ISO tag: k=v k=v`, quoting values with whitespace", () => {
    const line = formatJournalEntry({ at: Date.UTC(2026, 10, 29, 1, 2, 3), tag: "analysis", fields: { rootId: "r", outcome: "ran", error: "boom here", ok: true, ms: 5 } });
    expect(line).toBe('2026-11-29T01:02:03.000Z analysis: rootId=r outcome=ran error="boom here" ok=true ms=5');
  });

  it("tails the newest entries, oldest first", () => {
    journal("a", { n: 1 }, 1000);
    journal("b", { n: 2 }, 2000);
    journal("c", { n: 3 }, 3000);
    expect(journalTail(2).map((l) => l.split(" ")[1])).toEqual(["b:", "c:"]);
    expect(journalTail(0)).toEqual([]);
  });

  it("regression: a negative or non-numeric count is empty, never the whole ring (`slice(-0)`)", () => {
    journal("a", { n: 1 }, 1000);
    expect(journalTail(-3)).toEqual([]);
    expect(journalTail(Number.NaN)).toEqual([]);
    expect(journalTail(-0)).toEqual([]);
  });

  it("is bounded: the oldest entries drop past the cap", () => {
    for (let i = 0; i < JOURNAL_CAP + 10; i++) journal("t", { i }, i);
    const all = journalTail(JOURNAL_CAP + 50);
    expect(all).toHaveLength(JOURNAL_CAP);
    expect(all[0]).toContain("i=10");
  });

  it("mirrors each entry as one line to the sink", () => {
    const lines: string[] = [];
    useJournalSink((l) => lines.push(l));
    journal("schedule", { keep: "commit" }, 0);
    expect(lines).toEqual(["[journal] 1970-01-01T00:00:00.000Z schedule: keep=commit"]);
  });

  it("clearJournal empties the ring", () => {
    const sink = vi.fn();
    useJournalSink(sink);
    journal("x", {});
    clearJournal();
    expect(journalTail(10)).toEqual([]);
  });
});
