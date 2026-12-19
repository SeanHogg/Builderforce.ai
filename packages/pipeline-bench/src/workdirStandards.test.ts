import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryCassetteStore } from "./cassetteStore.js";
import { runBenchPrompt } from "./benchSuiteRunner.js";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";
import type { BenchDriver } from "./contract.js";
import { runBenchDriver } from "./driverKit.js";
import { buildReport } from "./report.js";
import { failedStandardIds } from "./standardsFails.js";
import { recordWorkdirStandards, runStandardsScope } from "./standardsScope.js";
import { workdirLedger } from "./workdirStandards.js";

const SWALLOWING = "export function load() {\n  try { work(); } catch {}\n}\n";
const CLEAN = "export const load = (): number => 1;\n";
const dirs: string[] = [];
const tempDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "bench-standards-"));
  dirs.push(dir);
  return dir;
};
const tick = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A driver on the kit with a copy of the `edit` fixture, whose run writes `src/load.ts` (or nothing) into it, after `delayMs`. */
const writingDriver = (body?: string, delayMs = 0): BenchDriver => ({
  surface: "on-prem",
  start: (prompt, _model, signal) => runBenchDriver("on-prem", prompt, signal, ({ workdir }) => ({
    async run() {
      await tick(delayMs);
      if (body !== undefined) {
        await mkdir(join(workdir!.root, "src"), { recursive: true });
        await writeFile(join(workdir!.root, "src", "load.ts"), body);
      }
      return { outcomeText: "done" };
    },
    stop() {},
  }), { workdir: true }),
});

/** A driver that opens no workdir at all. */
const workdirlessDriver: BenchDriver = { surface: "on-prem", start: async (prompt) => benchRun({ surface: "on-prem", promptId: prompt.id }) };

const editPrompt = benchPrompt({ id: "single-edit", fixture: "edit", accept: {} });

describe("workdirLedger", () => {
  it("fails catch-reports at the swallowing catch's file:line", async () => {
    const [fixture, root] = [await tempDir(), await tempDir()];
    await writeFile(join(fixture, "a.mjs"), "export const a = 1;\n");
    await writeFile(join(root, "a.mjs"), "export const a = 1;\n");
    await mkdir(join(root, "src"));
    await writeFile(join(root, "src", "load.ts"), SWALLOWING);
    const ledger = await workdirLedger(fixture, root);
    expect(ledger.find((row) => row.id === "catch-reports")).toEqual({ id: "catch-reports", verdict: "fail", at: ["src/load.ts:2"], atTotal: 1 });
  });

  it("fails nothing when the copy equals the fixture", async () => {
    const [fixture, root] = [await tempDir(), await tempDir()];
    await writeFile(join(fixture, "a.mjs"), "export const a = 1;\n");
    await writeFile(join(root, "a.mjs"), "export const a = 1;\n");
    expect(failedStandardIds(await workdirLedger(fixture, root))).toEqual([]);
  });
});

describe("runStandardsScope", () => {
  it("regression: a run that opened no workdir has no ledger (not measured), never a 0-fail one", async () => {
    const scope = runStandardsScope();
    await scope.run(async () => "no workdir");
    expect(scope.ledger()).toBeUndefined();
  });

  it("is a no-op outside a run's scope", async () => {
    await expect(recordWorkdirStandards("/nowhere/fixture", "/nowhere/root")).resolves.toBeUndefined();
  });

  it("reports a failed measurement and leaves the run without a ledger", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const scope = runStandardsScope();
    await scope.run(() => recordWorkdirStandards(join(tmpdir(), "bench-standards-missing-fixture"), join(tmpdir(), "bench-standards-missing-root")));
    expect(scope.ledger()).toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("engineering-standards ledger could not be measured"));
  });
});

describe("standards fails, measured on the run's workdir", () => {
  it("regression: a run that writes a file with a swallowing catch reports catch-reports as failed", async () => {
    const record = await runBenchPrompt("on-prem", writingDriver(SWALLOWING), editPrompt, { mode: "replay" }, memoryCassetteStore());
    expect(record.run.error).toBeUndefined();
    expect(failedStandardIds(record.run.standards ?? [])).toContain("catch-reports");
    const [cell] = buildReport("replay", [record]).cells;
    expect(cell!.standardsFailed).toContain("catch-reports");
    expect(cell!.standardsFails).toBe(cell!.standardsFailed!.length);
  });

  it("regression: a run that leaves its workdir untouched reports 0", async () => {
    const record = await runBenchPrompt("on-prem", writingDriver(), editPrompt, { mode: "replay" }, memoryCassetteStore());
    expect(record.run.standards).toBeDefined();
    expect(buildReport("replay", [record]).cells[0]!.standardsFails).toBe(0);
  });

  it("regression: a run that opened no workdir keeps its record, without a ledger: the cell is not measured, not 0", async () => {
    const record = await runBenchPrompt("on-prem", workdirlessDriver, editPrompt, { mode: "replay" }, memoryCassetteStore());
    expect(record.run.error).toBeUndefined();
    expect(record.run).not.toHaveProperty("standards");
    expect(buildReport("replay", [record]).cells[0]!.standardsFails).toBeUndefined();
  });

  it("regression: two concurrent runs never swap ledgers", async () => {
    // The swallowing run finishes LAST, so a shared (not per-run) scope would hand its ledger to the clean run too.
    const [dirty, clean] = await Promise.all([
      runBenchPrompt("on-prem", writingDriver(SWALLOWING, 40), editPrompt, { mode: "replay" }, memoryCassetteStore()),
      runBenchPrompt("on-prem", writingDriver(CLEAN, 0), editPrompt, { mode: "replay" }, memoryCassetteStore()),
    ]);
    expect(failedStandardIds(dirty.run.standards ?? [])).toContain("catch-reports");
    expect(clean.run.standards).toBeDefined();
    expect(failedStandardIds(clean.run.standards!)).not.toContain("catch-reports");
  });
});
