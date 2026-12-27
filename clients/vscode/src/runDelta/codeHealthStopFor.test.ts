import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionDeltaReport, SessionFinding } from "@builderforce/agent-tools/run-delta";

const config = vi.hoisted(() => ({ value: undefined as number | undefined, inspected: undefined as Record<string, unknown> | undefined }));
vi.mock("vscode", () => ({
  Uri: { file: (path: string) => ({ fsPath: path }) },
  workspace: {
    getConfiguration: () => ({
      get: (_key: string, fallback: number) => config.value ?? fallback,
      inspect: () => config.inspected,
    }),
  },
}));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));
vi.mock("../run/runBaselines", () => ({ runBaselineRepoOf: () => undefined }));
vi.mock("./fileStamp", () => ({ stampOf: async () => "stamp" }));

const { codeHealthStopFor } = await import("./codeHealthStopFor");
const { isExplicitSetting } = await import("./codeHealthStop");
const { MAX_CONSOLIDATION_ROUNDS } = await import("@builderforce/agent-tools/run-delta");

const finding: SessionFinding = {
  ruleId: "import-cycle", dimension: "quality", severity: "warn", lineage: "introduced", files: ["src/a.ts"],
  params: {}, blocking: false, confidence: "measured",
};
const report = (): SessionDeltaReport => ({
  runId: "r", headline: "worse", blocking: [], changedFiles: ["src/a.ts"], findings: [finding], truncated: false,
  counts: { introduced: 1, changed: 0, resolved: 0, persisting: 0 }, analyzers: [],
});
const ask = (hook: ReturnType<typeof codeHealthStopFor>, roundsSpent: number) =>
  hook({ codeChanged: true, touchedFiles: ["src/a.ts"], roundsSpent, task: "consolidate the duplicate slugify copies" } as never);

beforeEach(() => {
  config.value = undefined;
  config.inspected = undefined;
});

describe("isExplicitSetting", () => {
  it("is false for no inspection or only the default", () => {
    expect(isExplicitSetting(undefined)).toBe(false);
    expect(isExplicitSetting({})).toBe(false);
  });

  it("is true for a value in any scope the person can set", () => {
    expect(isExplicitSetting({ globalValue: 1 })).toBe(true);
    expect(isExplicitSetting({ workspaceValue: 0 })).toBe(true);
    expect(isExplicitSetting({ workspaceFolderValue: 2 })).toBe(true);
  });
});

describe("codeHealthStopFor explicit rounds", () => {
  it("regression: an explicit setting is the ceiling even on a consolidation task (a lower number is never raised)", async () => {
    config.value = 1;
    config.inspected = { workspaceValue: 1 };
    const measure = vi.fn(async () => report());
    const hook = codeHealthStopFor("/ws", undefined, measure as never);
    expect(await ask(hook, 1)).toBeNull();
    expect(measure).not.toHaveBeenCalled();
  });

  it("regression: the default setting leaves a consolidation task the consolidation ceiling", async () => {
    config.value = undefined;
    config.inspected = { defaultValue: 2 };
    const measure = vi.fn(async () => report());
    const hook = codeHealthStopFor("/ws", undefined, measure as never);
    expect(await ask(hook, 2)).not.toBeNull();
    expect(measure).toHaveBeenCalledTimes(1);
    expect(await ask(hook, MAX_CONSOLIDATION_ROUNDS)).toBeNull();
  });
});
