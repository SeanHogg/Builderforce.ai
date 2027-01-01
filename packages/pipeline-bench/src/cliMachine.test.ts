import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Baseline } from "./baseline.js";
import { writeRecord } from "./benchSuiteRunner.js";
import { main, type CliPorts } from "./cli.js";
import { cloudOnlyMatrix, goodRun, ports, REPO, writeCloudMatrix } from "./cli.test-util.js";
import { TIMED_PASSES } from "./machineSpeed.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tempOut = () => { const out = mkdtempSync(join(tmpdir(), "bench-cli-machine-")); dirs.push(out); return out; };
const baselineFile = join(REPO, "packages", "pipeline-bench", "baseline.json");

/** A machine whose every timed pass takes `passMs`: the clock moves only when it is read. */
function fakeMachine(passMs: number) {
  let at = 0;
  let reads = 0;
  return { machine: { now: () => { reads++; at += passMs; return at; }, cpuModel: () => "Test CPU" }, samples: () => reads / (2 * TIMED_PASSES) };
}

const realData = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
/** `read`'s data files (the cloud-only matrix by default) with `machineReferenceMs` pinned in the baseline. */
const calibrated = (referenceMs: unknown, read: CliPorts["readJson"] = cloudOnlyMatrix): CliPorts["readJson"] => <T>(file: string): T => {
  const json = read<T>(file);
  return file.endsWith("baseline.json") ? { ...json, machineReferenceMs: referenceMs } : json;
};

describe("main — the machine's speed", () => {
  it("is sampled before the first suite and after each one, and both reports carry it", async () => {
    const out = tempOut();
    const fake = fakeMachine(12);
    const samplesAtSuite: number[] = [];
    const { p, written } = ports(out, (dir) => {
      samplesAtSuite.push(fake.samples());
      const surface = dir === "api" ? "cloud" : "on-prem";
      writeRecord(out, surface, "read-only", 0, { run: goodRun(surface), drift: [] });
    }, 0, { machine: fake.machine });
    await main(["--surface", "cloud,on-prem", "--prompt", "read-only", "--runs", "1", "--out", out], p);
    expect(samplesAtSuite).toEqual([1, 2]);
    expect(JSON.parse(written.get(join(out, "bench-report.json"))!).machine).toMatchObject({ cpuModel: "Test CPU", medianMs: 12, samplesMs: [12, 12, 12] });
    expect(written.get(join(out, "bench-report.md"))).toContain("Test CPU · workload median 12 ms (samples 12, 12, 12)");
  });

  it.each([0, null, "12"])("regression: a machineReferenceMs of %j is refused before any suite runs or cassette is swapped", async (reference) => {
    const out = tempOut();
    const { p, runs, staged, written } = ports(out, () => {}, 0, { readJson: calibrated(reference, realData), machine: fakeMachine(10).machine });
    await expect(main(["--surface", "cloud", "--out", out], p)).rejects.toThrow(/machineReferenceMs must be a positive number/);
    await expect(main(["--mode", "record", "--model", "m", "--surface", "vscode", "--prompt", "read-only", "--out", out], p)).rejects.toThrow(/machineReferenceMs/);
    expect(runs).toEqual([]);
    expect(staged.map((s) => ({ promoted: s.promoted, discarded: s.discarded }))).toEqual([{ promoted: [], discarded: true }]);
    expect(written.size).toBe(0);
  });

  it("--update-baseline keeps the pinned reference", async () => {
    const out = tempOut();
    const { p, written } = ports(out, () => writeCloudMatrix(out), 0, { readJson: calibrated(10), machine: fakeMachine(12.5).machine });
    expect(await main(["--out", out, "--update-baseline"], p)).toBe(0);
    expect((JSON.parse(written.get(baselineFile)!) as Baseline).machineReferenceMs).toBe(10);
    expect(JSON.parse(written.get(join(out, "bench-report.json"))!).machine).toMatchObject({ referenceMs: 10, factor: 1.25 });
  });

  it("--update-baseline is refused on a machine past the cap, whose times cannot be normalised", async () => {
    const out = tempOut();
    const logged: string[] = [];
    const { p, written } = ports(out, () => writeCloudMatrix(out), 0, { readJson: calibrated(10), machine: fakeMachine(20).machine, log: (line) => { logged.push(line); } });
    expect(await main(["--out", out, "--update-baseline"], p)).toBe(1);
    expect(written.has(baselineFile)).toBe(false);
    expect(logged.join("\n")).toMatch(/--update-baseline refused: this machine is slower than the cap/);
  });
});
