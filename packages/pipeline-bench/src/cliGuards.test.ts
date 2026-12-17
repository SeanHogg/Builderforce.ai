import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeRecord } from "./benchSuiteRunner.js";
import { main } from "./cli.js";
import { cloudOnlyMatrix, goodRun, ports, REPO, writeCloudMatrix } from "./cli.test-util.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tempOut = () => { const out = mkdtempSync(join(tmpdir(), "bench-cli-guard-")); dirs.push(out); return out; };
const baselineFile = join(REPO, "packages", "pipeline-bench", "baseline.json");

describe("main — record mode per vocabulary", () => {
  it("regression: a selection covering only some surfaces of a vocabulary is refused, stages nothing and runs no suite", async () => {
    const out = tempOut();
    const logged: string[] = [];
    const { p, staged, runs } = ports(out, () => {}, 0, { log: (line) => logged.push(line) });
    expect(await main(["--mode", "record", "--model", "m", "--surface", "cloud", "--prompt", "read-only", "--out", out], p)).toBe(1);
    expect(staged).toEqual([]);
    expect(runs).toEqual([]);
    expect(logged.join("\n")).toMatch(/refusing to record[\s\S]*read-only \(canonical vocabulary\): recorded from the reference surface vscode alone; deselect cloud, which replays it/);
  });

  it("regression: recording the workforce alone replaces only the workforce vocabulary's cassette", async () => {
    const out = tempOut();
    const { p, staged } = ports(out, () => writeRecord(out, "workforce", "read-only", 0, { run: { ...goodRun("workforce"), promptId: "read-only" }, drift: [] }));
    await main(["--mode", "record", "--model", "m", "--surface", "workforce", "--prompt", "read-only", "--out", out], p);
    expect(staged[0]!.promoted).toEqual(["read-only/workforce"]);
    expect(staged[0]!.discarded).toBe(true);
  });
});

describe("main — --update-baseline after a failed suite", () => {
  it("regression: refuses to write baseline.json when any suite failed, and exits 1", async () => {
    const out = tempOut();
    const logged: string[] = [];
    const { p, written } = ports(out, () => writeCloudMatrix(out), 1, { log: (line) => logged.push(line), readJson: cloudOnlyMatrix });
    expect(await main(["--out", out, "--update-baseline"], p)).toBe(1);
    expect(written.has(baselineFile)).toBe(false);
    expect(logged.join("\n")).toMatch(/--update-baseline refused: 1 suite\(s\) failed/);
  });
});

describe("main — --update-baseline on a narrowed matrix", () => {
  it.each([
    { flag: "--surface", narrowing: ["--surface", "cloud"] },
    { flag: "--prompt", narrowing: ["--prompt", "read-only"] },
  ])("regression: refuses a $flag that narrows the matrix, runs no suite, writes no baseline and exits 1", async ({ narrowing }) => {
    const out = tempOut();
    const logged: string[] = [];
    const { p, written, runs } = ports(out, () => {}, 0, { log: (line) => logged.push(line) });
    expect(await main([...narrowing, "--out", out, "--update-baseline"], p)).toBe(1);
    expect(runs).toEqual([]);
    expect(written.has(baselineFile)).toBe(false);
    expect(logged.join("\n")).toMatch(/--update-baseline refused: --surface\/--prompt narrow the matrix/);
  });

  it("regression: a --surface naming every surface does not narrow the matrix", async () => {
    const out = tempOut();
    const { p, written } = ports(out, () => writeCloudMatrix(out), 0, { readJson: cloudOnlyMatrix });
    expect(await main(["--surface", "cloud", "--out", out, "--update-baseline", "--triage"], p)).toBe(0);
    expect(written.has(baselineFile)).toBe(true);
  });
});
