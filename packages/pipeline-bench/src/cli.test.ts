import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeRecord } from "./benchSuiteRunner.js";
import { main, parseCliArgs, selectTargets, suiteEnv } from "./cli.js";
import { cloudOnlyMatrix, goodRun, ports, REPO, writeCloudMatrix } from "./cli.test-util.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("parseCliArgs", () => {
  it("defaults to replay, 5 runs, every surface and prompt", () => {
    expect(parseCliArgs([], "/out")).toEqual({ mode: "replay", runs: 5, out: "/out", updateBaseline: false });
  });

  it("reads repeated and comma-separated selections, --repeat as --runs", () => {
    expect(parseCliArgs(["--surface", "vscode,cloud", "--surface", "rovr", "--prompt", "greeting", "--repeat", "3", "--mode", "live"], "/out"))
      .toEqual({ mode: "live", runs: 3, out: "/out", updateBaseline: false, surfaces: ["vscode", "cloud", "rovr"], prompts: ["greeting"] });
  });

  it("refuses a bad mode, a bad run count and a non-replay baseline update", () => {
    expect(() => parseCliArgs(["--mode", "fast"], "/o")).toThrow(/--mode/);
    expect(() => parseCliArgs(["--runs", "0"], "/o")).toThrow(/--runs/);
    expect(() => parseCliArgs(["--mode", "live", "--update-baseline"], "/o")).toThrow(/replay/);
  });
});

describe("parseCliArgs --triage", () => {
  it("is accepted only beside --update-baseline", () => {
    expect(parseCliArgs(["--update-baseline", "--triage"], "/o")).toMatchObject({ updateBaseline: true, triage: true });
    expect(() => parseCliArgs(["--triage"], "/o")).toThrow(/--update-baseline/);
  });
});

describe("selectTargets / suiteEnv", () => {
  const targets = { vscode: { dir: "clients/vscode", suite: "a" }, cloud: { dir: "api", suite: "b" } };

  it("selects from the data, in its order, and names an unknown surface", () => {
    expect(selectTargets(targets, ["cloud"]).map(([s]) => s)).toEqual(["cloud"]);
    expect(selectTargets(targets).map(([s]) => s)).toEqual(["vscode", "cloud"]);
    expect(() => selectTargets(targets, ["mobile"])).toThrow(/mobile/);
  });

  it("passes the run's settings to every suite through the bench env", () => {
    expect(suiteEnv({ mode: "record", runs: 2, out: "/o", updateBaseline: false, prompts: ["a", "b"], model: "m" }))
      .toEqual({ PIPELINE_BENCH_OUT: "/o", PIPELINE_BENCH_RUNS: "2", PIPELINE_BENCH_MODE: "record", PIPELINE_BENCH_PROMPTS: "a,b", PIPELINE_BENCH_MODEL: "m" });
  });
});

describe("main", () => {
  it("runs each selected surface's own vitest on its suite and passes when they agree inside budget", async () => {
    const out = mkdtempSync(join(tmpdir(), "bench-cli-"));
    dirs.push(out);
    const { p, written, runs } = ports(out, (dir) => writeRecord(out, dir === "api" ? "cloud" : "on-prem", "read-only", 0, { run: goodRun(dir === "api" ? "cloud" : "on-prem"), drift: [] }));
    const code = await main(["--surface", "cloud,on-prem", "--prompt", "read-only", "--runs", "1", "--out", out], p);
    expect(runs.map((r) => r.args.slice(0, 4).join(" "))).toEqual([
      "exec vitest run src/application/runtime/bench.suite.test.ts",
      "exec vitest run src/run/bench.suite.test.ts",
    ]);
    expect(code).toBe(0);
    expect(written.get(join(out, "bench-report.md"))).toContain("No findings");
    expect(JSON.parse(written.get(join(out, "bench-report.json"))!).cells).toHaveLength(2);
  });

  it("regression: a suite that could not run fails the bench and is named in the report", async () => {
    const out = mkdtempSync(join(tmpdir(), "bench-cli-"));
    dirs.push(out);
    const { p, written } = ports(out, () => {}, 1);
    expect(await main(["--surface", "cloud", "--out", out], p)).toBe(1);
    expect(written.get(join(out, "bench-report.md"))).toContain("cloud: its bench suite exited 1");
  });

  it("record mode needs a pinned model and records into a staging root it discards, promoting nothing that did not record", async () => {
    const out = mkdtempSync(join(tmpdir(), "bench-cli-"));
    dirs.push(out);
    const { p, staged, runs } = ports(out, () => {});
    await expect(main(["--mode", "record", "--surface", "cloud", "--out", out], p)).rejects.toThrow(/--model/);
    await main(["--mode", "record", "--model", "m", "--surface", "vscode,cloud,on-prem", "--prompt", "read-only", "--out", out], p);
    expect(staged).toHaveLength(1);
    expect(runs.every((r) => r.env.PIPELINE_BENCH_CASSETTES === staged[0]!.root)).toBe(true);
    expect(staged[0]!.promoted).toEqual([]);
    expect(staged[0]!.discarded).toBe(true);
  });

  it("--update-baseline rewrites baseline.json from the measured run", async () => {
    const out = mkdtempSync(join(tmpdir(), "bench-cli-"));
    dirs.push(out);
    const { p, written } = ports(out, () => writeCloudMatrix(out), 0, { readJson: cloudOnlyMatrix });
    expect(await main(["--out", out, "--update-baseline"], p)).toBe(0);
    const baselineFile = join(REPO, "packages", "pipeline-bench", "baseline.json");
    const baseline = JSON.parse(written.get(baselineFile)!);
    expect(baseline.prompts["read-only"].stages.start).toEqual({ p95Ms: 2 });
    expect(baseline.knownFindings).toEqual([]);
  });

  it("regression: relative --out and PIPELINE_BENCH_CASSETTES are resolved against the caller's cwd before any suite runs", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "bench-cli-"));
    dirs.push(cwd);
    const { p, runs } = ports(cwd, (dir) => writeRecord(join(cwd, "rel-out"), "cloud", "read-only", 0, { run: goodRun("cloud"), drift: [] }), 0, { env: { PIPELINE_BENCH_CASSETTES: "my-cassettes" } });
    await main(["--surface", "cloud", "--prompt", "read-only", "--runs", "1", "--out", "rel-out"], p);
    expect(runs[0]!.env.PIPELINE_BENCH_OUT).toBe(resolve(cwd, "rel-out"));
    expect(runs[0]!.env.PIPELINE_BENCH_CASSETTES).toBe(resolve(cwd, "my-cassettes"));
  });

  it("regression: a surface whose suite exits 0 but writes no record fails the bench (suite ran nothing)", async () => {
    const out = mkdtempSync(join(tmpdir(), "bench-cli-"));
    dirs.push(out);
    const { p, written } = ports(out, (dir) => { if (dir === "api") writeRecord(out, "cloud", "read-only", 0, { run: goodRun("cloud"), drift: [] }); });
    expect(await main(["--surface", "cloud,on-prem", "--prompt", "read-only", "--runs", "1", "--out", out], p)).toBe(1);
    const md = written.get(join(out, "bench-report.md"))!;
    expect(md).toContain("on-prem: suite ran nothing");
    expect(md).toMatch(/NEW \| on-prem \| read-only \| missing/);
  });

  it("regression: --update-baseline refuses an untriaged finding, and writes it with an empty divergence under --triage", async () => {
    const out = mkdtempSync(join(tmpdir(), "bench-cli-"));
    dirs.push(out);
    const failing = () => writeCloudMatrix(out, "read-only", { error: "boom" });
    const { p, written } = ports(out, failing, 0, { readJson: cloudOnlyMatrix });
    await expect(main(["--out", out, "--update-baseline"], p)).rejects.toThrow(/no divergence id/);
    await main(["--out", out, "--update-baseline", "--triage"], p);
    const known = JSON.parse(written.get(join(REPO, "packages", "pipeline-bench", "baseline.json"))!).knownFindings;
    expect(known).toContainEqual({ id: "read-only | cloud | accepted | true | false", divergence: "", note: expect.stringContaining("accepted") });
  });
});
