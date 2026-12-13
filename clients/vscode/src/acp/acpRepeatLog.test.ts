import { describe, expect, it, vi } from "vitest";
import { clipLogLine, createRepeatLog, stderrLineKey } from "./acpRepeatLog";

describe("createRepeatLog", () => {
  it("logs the first occurrence, then only a count at each power of ten", () => {
    const log = vi.fn();
    const repeats = createRepeatLog(log);
    for (let i = 0; i < 100; i++) repeats.note("k", "msg");
    expect(log.mock.calls.map((c) => c[0])).toEqual(["msg", "msg (repeated 10 times)", "msg (repeated 100 times)"]);
  });

  it("counts keys independently and reset(prefix) starts a prefix afresh", () => {
    const log = vi.fn();
    const repeats = createRepeatLog(log);
    repeats.note("s1:a", "one");
    repeats.note("s2:a", "two");
    repeats.note("s1:a", "one");
    expect(log).toHaveBeenCalledTimes(2);
    repeats.reset("s1:");
    repeats.note("s1:a", "one");
    repeats.note("s2:a", "two");
    expect(log).toHaveBeenCalledTimes(3);
  });
});

describe("stderr line helpers", () => {
  it("keys two lines that differ only by colour codes and timestamp the same", () => {
    const a = "\u001b[2m2026-12-13T13:23:57.540742Z\u001b[0m ERROR failed to refresh available models";
    const b = "\u001b[2m2026-12-13T13:23:58.130921Z\u001b[0m ERROR failed to refresh available models";
    expect(stderrLineKey(a)).toBe(stderrLineKey(b));
  });

  it("clips a long line and keeps a short one", () => {
    expect(clipLogLine("short")).toBe("short");
    const clipped = clipLogLine("x".repeat(1000));
    expect(clipped.length).toBeLessThan(500);
    expect(clipped).toContain("600 more chars");
  });
});

describe("regression: a flood of identical agent stderr lines and out-of-turn chunks logs once with a count, not per line", () => {
  it("regression: 1000 identical codex 'unknown variant max' lines produce 4 log calls", () => {
    const log = vi.fn();
    const repeats = createRepeatLog(log);
    const line = (t: number): string => `2026-12-13T13:23:${t}Z ERROR failed to refresh available models: unknown variant \`max\``;
    for (let i = 0; i < 1000; i++) repeats.note(stderrLineKey(line(i)), clipLogLine(line(i)));
    expect(log).toHaveBeenCalledTimes(4);
  });

  it("regression: 500 out-of-turn agent_thought_chunk notes for one session log 3 times, and a new turn logs again", () => {
    const log = vi.fn();
    const repeats = createRepeatLog(log);
    for (let i = 0; i < 500; i++) repeats.note("s:agent_thought_chunk", "late chunk");
    expect(log).toHaveBeenCalledTimes(3);
    repeats.reset("s:");
    repeats.note("s:agent_thought_chunk", "late chunk");
    expect(log).toHaveBeenCalledTimes(4);
  });
});
