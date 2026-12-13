/**
 * PERF BUDGET (deterministic): the ACP repeat log. 2026-12-13: codex printed `failed to refresh available models` on every refresh
 * and each stderr line became a host-log line, which costs extension-host time. The budget (`perf-baseline.json`) is the number of
 * log lines 1000 identical errors may produce; lines are counted, nothing is timed.
 */

import { describe, expect, it, vi } from "vitest";
import { perfBaselineForTests } from "../diagnostics/perfBaseline.test-util";
import { clipLogLine, createRepeatLog, stderrLineKey } from "./acpRepeatLog";

const budget = perfBaselineForTests().budgets.acpLogLinesPer1000.max;
const FLOOD = 1000;

describe("regression: an ACP flood of identical errors stays within the log-line budget", () => {
  it("1000 identical stderr lines, each with its own timestamp and colour codes, log at most the budgeted lines", () => {
    const log = vi.fn();
    const repeats = createRepeatLog(log);
    const line = (i: number): string => `\u001b[2m2026-12-13T13:23:${String(i % 60).padStart(2, "0")}.${i}Z\u001b[0m ERROR failed to refresh available models: unknown variant \`max\``;
    for (let i = 0; i < FLOOD; i++) repeats.note(stderrLineKey(line(i)), clipLogLine(line(i)));
    expect(log.mock.calls.length).toBeLessThanOrEqual(budget);
    expect(log.mock.calls.length).toBeGreaterThan(0);
  });

  it("1000 identical out-of-turn session chunks log at most the budgeted lines, and the count is never lost", () => {
    const log = vi.fn();
    const repeats = createRepeatLog(log);
    for (let i = 0; i < FLOOD; i++) repeats.note("s1:agent_thought_chunk", "late chunk");
    expect(log.mock.calls.length).toBeLessThanOrEqual(budget);
    expect(log.mock.calls.at(-1)?.[0]).toContain("repeated 1000 times");
  });

  it("a repeat log that logged every line would exceed the budget (the budget bites)", () => {
    expect(FLOOD).toBeGreaterThan(budget);
  });
});
