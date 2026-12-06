import { describe, expect, it, vi } from "vitest";
import { createMemoryLocalFirstStore } from "@builderforce/local-first";
import { createCodeSizeAtRun, measuresCodeSize } from "./codeSizeAtRun";
import type { StoredRunDelta } from "./runDeltaRecords";

const SUMMARY = { files: 2, physicalLines: 0, codeLines: 1_000, testCodeLines: 300, godFiles: 4, largest: [], byTopDir: {} };
const ROOT = "/work/repo";

const metric = (metricId: string, before: number | null, after: number | null) => ({ metricId, before, after });
const stored = (metrics: Array<ReturnType<typeof metric>>): StoredRunDelta => ({
  value: { delta: { dimensions: [{ id: "quality", metrics }] } },
  local: { root: ROOT },
} as unknown as StoredRunDelta);

function setup(head = "abc123") {
  const store = createMemoryLocalFirstStore();
  const measure = vi.fn(async () => ({ summary: SUMMARY, commit: head, scope: ".", truncated: false, skipped: [] }) as never);
  const headOf = vi.fn(async () => head);
  const log = vi.fn();
  const atRun = createCodeSizeAtRun({
    store, deviceId: () => "device", repositoryRoot: async (folder) => folder, headOf, identityOf: async () => "https://example.test/repo.git", measure, log,
  });
  return { atRun, measure, headOf, log, store };
}

describe("measuresCodeSize", () => {
  it("measures work and an absent mode, never chat", () => {
    expect(measuresCodeSize("work")).toBe(true);
    expect(measuresCodeSize(undefined)).toBe(true);
    expect(measuresCodeSize("chat")).toBe(false);
  });
});

describe("codeSizeAtRun", () => {
  it("regression: a chat-mode run performs no measurement and records nothing; a work-mode run does", async () => {
    const chat = setup();
    chat.atRun.begin({ runId: "r1", chatMode: "chat", folders: [ROOT] });
    expect(await chat.atRun.finish({ runId: "r1", chatMode: "chat" }, stored([metric("code.lines", 10, 12), metric("code.godFiles", 0, 0)]))).toBeUndefined();
    expect(chat.headOf).not.toHaveBeenCalled();
    expect(chat.measure).not.toHaveBeenCalled();

    const work = setup();
    work.atRun.begin({ runId: "r2", chatMode: "work", folders: [ROOT] });
    const recorded = await work.atRun.finish({ runId: "r2", chatMode: "work" }, stored([metric("code.lines", 10, 7), metric("code.godFiles", 1, 0)]));
    expect(work.measure).toHaveBeenCalledTimes(1);
    expect(recorded).toMatchObject({
      kind: "code-size-run", run: "r2",
      after: { codeLines: 997, godFiles: 3 },
      delta: { codeLines: -3, godFiles: -1, percent: -0.3 },
    });
  });

  it("walks the tree once per (repository, HEAD): a second run on the same commit reads the cache", async () => {
    const { atRun, measure } = setup();
    atRun.begin({ runId: "a", folders: [ROOT] });
    await atRun.finish({ runId: "a" }, stored([metric("code.lines", 0, 0), metric("code.godFiles", 0, 0)]));
    atRun.begin({ runId: "b", folders: [ROOT] });
    await atRun.finish({ runId: "b" }, stored([metric("code.lines", 0, 0), metric("code.godFiles", 0, 0)]));
    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("begin returns before the measurement settles (it never delays the run)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const store = createMemoryLocalFirstStore();
    const atRun = createCodeSizeAtRun({
      store, deviceId: () => "d", repositoryRoot: async (f) => f, headOf: async () => "h", identityOf: async () => "id", log: vi.fn(),
      measure: async () => { await gate; return { summary: SUMMARY, commit: "h", scope: ".", truncated: false, skipped: [] } as never; },
    });
    atRun.begin({ runId: "slow", folders: [ROOT] });
    release();
    expect(await atRun.finish({ runId: "slow" }, stored([metric("code.lines", 1, 1), metric("code.godFiles", 0, 0)]))).toMatchObject({ before: { codeLines: 1_000 } });
  });

  it("reports a failed or capped measurement and records nothing, without failing", async () => {
    const store = createMemoryLocalFirstStore();
    const log = vi.fn();
    const atRun = createCodeSizeAtRun({
      store, deviceId: () => "d", repositoryRoot: async (f) => f, headOf: async () => "h", identityOf: async () => "id", log,
      measure: async () => ({ summary: SUMMARY, commit: "h", scope: ".", truncated: true, skipped: [] }) as never,
    });
    atRun.begin({ runId: "x", folders: [ROOT] });
    expect(await atRun.finish({ runId: "x" }, stored([metric("code.lines", 1, 1), metric("code.godFiles", 0, 0)]))).toBeUndefined();
    expect(log).toHaveBeenCalled();
  });

  it("records nothing when the run's code.lines metric was not measured", async () => {
    const { atRun } = setup();
    atRun.begin({ runId: "n", folders: [ROOT] });
    expect(await atRun.finish({ runId: "n" }, stored([metric("code.lines", null, null), metric("code.godFiles", 0, 0)]))).toBeUndefined();
  });
});
