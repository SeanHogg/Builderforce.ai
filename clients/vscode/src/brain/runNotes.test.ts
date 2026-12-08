import { beforeEach, describe, expect, it, vi } from "vitest";

const hostLog = vi.fn();
const settledAnswerOf = vi.fn();
vi.mock("@builderforce/agent-tools", () => ({
  RunKnowledgeRecorder: class {
    isEmpty = true;
    note() { this.isEmpty = false; }
  },
}));
vi.mock("@builderforce/agent-run/memory", () => ({ finishedRun: (_n: unknown, answer: unknown) => ({ answer }) }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ getRunSnapshot: () => ({}) }));
vi.mock("../run/hostRunLifecycle", () => ({ settledAnswerOf: (...a: unknown[]) => settledAnswerOf(...a) }));
vi.mock("../host/hostLog", () => ({ hostLog: (...a: unknown[]) => hostLog(...a) }));

import { createRunNotes } from "./runNotes";

const since = { startedAt: "2026-12-08T00:00:00Z", seen: new Set<number>() };
const opts = {} as never;

beforeEach(() => {
  hostLog.mockReset();
  settledAnswerOf.mockReset().mockReturnValue({ learn: true, answer: "done" });
});

describe("createRunNotes", () => {
  it("notesFor returns one recorder per key", () => {
    const { notesFor } = createRunNotes({});
    expect(notesFor(1)).toBe(notesFor(1));
    expect(notesFor(1)).not.toBe(notesFor(2));
  });

  it("an empty recorder writes no note and is dropped", async () => {
    const sessionNote = vi.fn();
    const { notesFor, flushNote } = createRunNotes({ sessionNote });
    const first = notesFor(1);
    await flushNote(1, 10, opts, since);
    expect(sessionNote).not.toHaveBeenCalled();
    expect(notesFor(1)).not.toBe(first);
  });

  it("a recorder with notes is flushed to the chat's session note with the settled answer", async () => {
    const sessionNote = vi.fn().mockResolvedValue(undefined);
    const { notesFor, flushNote } = createRunNotes({ sessionNote });
    (notesFor(1) as unknown as { note(): void }).note();
    await flushNote(1, 10, opts, since);
    expect(sessionNote).toHaveBeenCalledWith(10, { answer: "done" }, expect.objectContaining({ learn: true }));
  });

  it("regression: a failed note is reported, never thrown and never silent", async () => {
    const sessionNote = vi.fn().mockRejectedValue(new Error("disk full"));
    const { notesFor, flushNote } = createRunNotes({ sessionNote });
    (notesFor(1) as unknown as { note(): void }).note();
    await expect(flushNote(1, 10, opts, since)).resolves.toBeUndefined();
    expect(hostLog).toHaveBeenCalledWith(expect.stringContaining("disk full"));
  });
});
