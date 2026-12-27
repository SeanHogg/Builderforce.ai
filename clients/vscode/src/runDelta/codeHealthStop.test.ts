import { describe, expect, it, vi } from "vitest";
import type { SessionDeltaReport, SessionFinding } from "@builderforce/agent-tools/run-delta";
import {
  baselineChoice, clampFixRounds, composeStopHooks, createCodeHealthStop, DEFAULT_MEASURE_BUDGET_MS, type CodeHealthStopDeps,
} from "./codeHealthStop";

const finding: SessionFinding = {
  ruleId: "import-cycle", dimension: "quality", severity: "warn", lineage: "introduced", files: ["src/a.ts"],
  params: {}, blocking: false, confidence: "measured",
};
const report = (findings: SessionFinding[]): SessionDeltaReport => ({
  runId: "r", headline: "worse", blocking: [], changedFiles: ["src/a.ts"], findings, truncated: false,
  counts: { introduced: findings.length, changed: 0, resolved: 0, persisting: 0 }, analyzers: [],
});
const input = (over: Partial<{ codeChanged: boolean; touchedFiles: string[]; probe: boolean }> = {}) =>
  ({ codeChanged: true, touchedFiles: ["src/a.ts"], requestText: "do it", round: 0, ...over });

type Deps = CodeHealthStopDeps & { measure: ReturnType<typeof vi.fn>; stamp: ReturnType<typeof vi.fn>; onError: ReturnType<typeof vi.fn> };
function deps(over: Partial<CodeHealthStopDeps> = {}): Deps {
  return {
    maxRounds: () => 2, root: () => "/ws", measure: vi.fn(async () => report([finding])), stamp: vi.fn(async () => "s1"), onError: vi.fn(), ...over,
  } as never;
}

describe("createCodeHealthStop", () => {
  it("nudges with the fix prompt, measuring the run's touched files", async () => {
    const d = deps();
    const nudge = await createCodeHealthStop(d)(input());
    expect(nudge).toContain("import-cycle");
    expect(d.measure).toHaveBeenCalledWith(["src/a.ts"], expect.any(AbortSignal), expect.any(Number), { consolidation: false, named: [] });
  });

  it("regression: a run that changed nothing is never measured", async () => {
    const d = deps();
    const hook = createCodeHealthStop(d);
    expect(await hook(input({ codeChanged: false }))).toBeNull();
    expect(await hook(input({ touchedFiles: [] }))).toBeNull();
    expect(d.measure).not.toHaveBeenCalled();
  });

  it("regression: the third ask after two nudges returns null (the hook keeps its own counter)", async () => {
    let n = 0;
    const d = deps({ stamp: vi.fn(async () => `s${n++}`) });
    const hook = createCodeHealthStop(d);
    const first = await hook(input());
    const second = await hook(input());
    expect(first).not.toContain("say which and why");
    expect(second).toContain("say which and why"); // round 2 of 2 is the last
    expect(await hook(input())).toBeNull();
    expect(d.measure).toHaveBeenCalledTimes(2);
  });

  it("regression: a probe never measures and never spends a round", async () => {
    const d = deps();
    const hook = createCodeHealthStop(d);
    expect(await hook(input({ probe: true }))).toBeNull();
    expect(d.measure).not.toHaveBeenCalled();
    expect(d.stamp).not.toHaveBeenCalled();
    // Both rounds are still there for the real asks.
    let n = 0;
    d.stamp.mockImplementation(async () => `s${n++}`);
    expect(await hook(input())).not.toBeNull();
    expect(await hook(input())).not.toBeNull();
  });

  it("regression: the measurement's budget is below the hook's ceiling, so its static fallback can land first", async () => {
    const d = deps();
    await createCodeHealthStop(d)(input());
    const budget = d.measure.mock.calls[0]![2] as number;
    expect(budget).toBeLessThan(DEFAULT_MEASURE_BUDGET_MS);
    const custom = deps({ budgetMs: 60_000 });
    await createCodeHealthStop(custom)(input());
    expect(custom.measure.mock.calls[0]![2]).toBeLessThan(60_000);
  });

  it("regression: files unchanged since a clean measurement are not measured again", async () => {
    const d = deps({ measure: vi.fn(async () => report([])) as never });
    const hook = createCodeHealthStop(d);
    expect(await hook(input())).toBeNull();
    expect(await hook(input())).toBeNull();
    expect(d.measure).toHaveBeenCalledTimes(1);
  });

  it("measures again once a file changed after a clean measurement", async () => {
    let n = 0;
    const d = deps({ measure: vi.fn(async () => report([])) as never, stamp: vi.fn(async () => `s${n++}`) });
    const hook = createCodeHealthStop(d);
    await hook(input());
    await hook(input());
    expect(d.measure).toHaveBeenCalledTimes(2);
  });

  it("a measurement that nudged is not remembered as clean", async () => {
    const d = deps({ maxRounds: () => 2 });
    const hook = createCodeHealthStop(d);
    await hook(input());
    await hook(input());
    expect(d.measure).toHaveBeenCalledTimes(2);
  });

  it("a failing stamp is reported and the run is still measured", async () => {
    const boom = new Error("stat");
    const d = deps({ stamp: vi.fn(async () => { throw boom; }) });
    expect(await createCodeHealthStop(d)(input())).not.toBeNull();
    expect(d.onError).toHaveBeenCalledWith(boom);
  });

  it("regression: a throwing measure reports and lets the run end", async () => {
    const boom = new Error("boom");
    const d = deps({ measure: vi.fn(async () => { throw boom; }) as never });
    expect(await createCodeHealthStop(d)(input())).toBeNull();
    expect(d.onError).toHaveBeenCalledWith(boom);
  });

  it("regression: a measurement past its ceiling is reported and the run ends", async () => {
    const d = deps({ budgetMs: 5, measure: vi.fn(() => new Promise<SessionDeltaReport>(() => undefined)) as never });
    expect(await createCodeHealthStop(d)(input())).toBeNull();
    expect(d.onError).toHaveBeenCalledTimes(1);
  });

  it("is off with 0 rounds or no root", async () => {
    const off = deps({ maxRounds: () => 0 });
    const noRoot = deps({ root: () => undefined });
    expect(await createCodeHealthStop(off)(input())).toBeNull();
    expect(await createCodeHealthStop(noRoot)(input())).toBeNull();
    expect(off.measure).not.toHaveBeenCalled();
    expect(noRoot.measure).not.toHaveBeenCalled();
  });
});

describe("baselineChoice", () => {
  it("regression: the run's own baseline is used when it has one, HEAD only when it has none", () => {
    const baseline = { repo: { root: "/ws", name: "ws", repository: "/ws", files: {} }, runId: "r1" };
    expect(baselineChoice(baseline)).toEqual({ baseline });
    expect(baselineChoice(baseline)).not.toHaveProperty("base");
    expect(baselineChoice(undefined)).toEqual({ base: "HEAD" });
  });
});

describe("composeStopHooks", () => {
  it("returns undefined with no hooks and the hook itself with one", () => {
    const one = async () => "x";
    expect(composeStopHooks(undefined, undefined)).toBeUndefined();
    expect(composeStopHooks(undefined, one)).toBe(one);
  });

  it("the first non-empty nudge wins and later hooks are not asked", async () => {
    const later = vi.fn(async () => "later");
    const hook = composeStopHooks(async () => null, async () => "first", later)!;
    expect(await hook(input())).toBe("first");
    expect(later).not.toHaveBeenCalled();
  });

  it("falls through to the next hook when one is empty", async () => {
    const hook = composeStopHooks(async () => "  ", async () => "second")!;
    expect(await hook(input())).toBe("second");
  });
});

describe("clampFixRounds", () => {
  it("clamps to 0..2 and defaults a non-number to 2", () => {
    expect(clampFixRounds(-3)).toBe(0);
    expect(clampFixRounds(0)).toBe(0);
    expect(clampFixRounds(1.9)).toBe(1);
    expect(clampFixRounds(9)).toBe(2);
    expect(clampFixRounds(undefined)).toBe(2);
  });
});
