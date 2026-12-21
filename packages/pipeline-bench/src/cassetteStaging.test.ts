import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import { SUITE_DIR, writeRecord } from "./benchSuiteRunner.js";
import { createBenchModel } from "./cassette.js";
import { fileCassetteStaging, fileCassetteStore, type CassetteEntry } from "./cassetteStore.js";
import { main } from "./cli.js";
import { goodRun, ports } from "./cli.test-util.js";
import type { BenchRun } from "./contract.js";
import { benchRecorder } from "./driverKit.js";
import { loadSuite } from "./suite.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const temp = (prefix: string) => { const dir = mkdtempSync(join(tmpdir(), prefix)); dirs.push(dir); return dir; };

const turn = (text: string, vocabulary = "canonical", turnId = "0"): CassetteEntry => ({
  promptId: "read-only", vocabulary, lane: "main", turn: turnId, requestHashes: { vscode: "h" }, response: { text, toolCalls: [], finishReason: "stop", model: "m" },
});
const fileOf = (root: string, vocabulary = "canonical", turnId = "0") => join(root, "read-only", vocabulary, "main", `${turnId}.json`);

describe("fileCassetteStaging", () => {
  it("stages into a fresh root and promotes one (prompt, vocabulary) cassette over the committed one", () => {
    const committed = temp("bench-staging-committed-");
    fileCassetteStore(committed).write(turn("old"));
    fileCassetteStore(committed).write(turn("old", "canonical", "1"));
    fileCassetteStore(committed).write(turn("legacy", "legacy"));
    const staging = fileCassetteStaging(committed, () => temp("bench-staging-root-"));
    fileCassetteStore(staging.root).write(turn("new"));
    staging.promote("read-only", "canonical");
    expect(fileCassetteStore(committed).read("read-only", "canonical", "main", "0")?.response.text).toBe("new");
    expect(existsSync(fileOf(committed, "canonical", "1"))).toBe(false);
    expect(fileCassetteStore(committed).read("read-only", "legacy", "main", "0")?.response.text).toBe("legacy");
  });

  it("discard removes the staging root and leaves the committed cassettes alone", () => {
    const committed = temp("bench-staging-committed-");
    fileCassetteStore(committed).write(turn("old"));
    const before = readFileSync(fileOf(committed));
    const staging = fileCassetteStaging(committed);
    fileCassetteStore(staging.root).write(turn("new"));
    staging.discard();
    expect(existsSync(staging.root)).toBe(false);
    expect(readFileSync(fileOf(committed)).equals(before)).toBe(true);
  });
});

describe("main — record mode stages before it replaces", () => {
  /** A vscode "suite" that records turn 0, then writes a run whose error (or none) is `error`. */
  const recordingSuite = (out: string, error?: string) => {
    let staged = "";
    const run = (_cmd: string, _args: readonly string[], { env }: { cwd: string; env: Record<string, string> }) => {
      staged = env.PIPELINE_BENCH_CASSETTES!;
      fileCassetteStore(staged).write(turn("new"));
      writeRecord(out, "vscode", "read-only", 0, { run: { ...goodRun("vscode"), ...(error ? { error } : {}) }, drift: [] });
      return 0;
    };
    return { run, stagedRoot: () => staged };
  };

  const record = async (error?: string) => {
    const out = temp("bench-staging-out-");
    const committed = temp("bench-staging-committed-");
    fileCassetteStore(committed).write(turn("old"));
    const before = readFileSync(fileOf(committed));
    const suite = recordingSuite(out, error);
    const { p } = ports(out, () => {}, 0, { env: { PIPELINE_BENCH_CASSETTES: committed }, run: suite.run, stageRecording: (root) => fileCassetteStaging(root) });
    await main(["--mode", "record", "--model", "m", "--surface", "vscode", "--prompt", "read-only", "--out", out], p);
    return { committed, before, stagedRoot: suite.stagedRoot() };
  };

  it("regression: a pin mismatch leaves the prior cassette byte-identical and removes the staging root", async () => {
    const { committed, before, stagedRoot } = await record("pipeline-bench: recording is pinned to 'm' but turn read-only main/1 was answered by 'other'; nothing was recorded for it");
    expect(stagedRoot).not.toBe(committed);
    expect(readFileSync(fileOf(committed)).equals(before)).toBe(true);
    expect(existsSync(stagedRoot)).toBe(false);
  });

  it("regression: a pin mismatch the surface swallows on turn 2, in a run that still ends ok, is not promoted and the prior cassette stays byte-identical", async () => {
    const out = temp("bench-staging-out-");
    const committed = temp("bench-staging-committed-");
    fileCassetteStore(committed).write(turn("old"));
    const before = readFileSync(fileOf(committed));
    const logged: string[] = [];
    let stagedRoot = "";
    let finished: BenchRun | undefined;
    const run = async (_cmd: string, _args: readonly string[], { env }: { cwd: string; env: Record<string, string> }) => {
      stagedRoot = env.PIPELINE_BENCH_CASSETTES!;
      const prompt = loadSuite(SUITE_DIR).find((p) => p.id === "read-only")!;
      let asked = 0;
      // The real model answers turn 2 with a fallback, not the pinned model.
      const real: ModelTransport = { complete: async () => { const n = asked++; return { content: `turn ${n}`, model: n === 2 ? "fallback" : "m" }; } };
      const model = createBenchModel({ mode: "record", promptId: "read-only", surface: "vscode", vocabulary: "canonical", store: fileCassetteStore(stagedRoot), pin: "m", realModel: () => real });
      const recorder = benchRecorder("vscode", prompt);
      const transport = recorder.transport(model.decorateTransport());
      // The surface retries a failed turn and carries on, so its run ends ok.
      for (let i = 0; i < 4; i += 1) await transport.complete({ messages: [{ role: "user", content: `step ${i}` }] }).catch(() => undefined);
      finished = recorder.finish({ outcomeText: "Hello! Done." });
      writeRecord(out, "vscode", "read-only", 0, { run: finished, drift: model.requests() });
      return 0;
    };
    const { p } = ports(out, () => {}, 0, { env: { PIPELINE_BENCH_CASSETTES: committed }, run, stageRecording: (root) => fileCassetteStaging(root), log: (line) => logged.push(line) });
    await main(["--mode", "record", "--model", "m", "--surface", "vscode", "--prompt", "read-only", "--out", out], p);
    expect(finished!.error).toBeUndefined();
    expect(finished!.turns!.map((t) => t.error !== undefined)).toEqual([false, false, true, false]);
    expect(readFileSync(fileOf(committed)).equals(before)).toBe(true);
    expect(existsSync(fileOf(committed, "canonical", "1"))).toBe(false);
    expect(existsSync(fileOf(committed, "canonical", "3"))).toBe(false);
    expect(logged.join("\n")).toMatch(/read-only \(canonical vocabulary\) not re-recorded: vscode \(pipeline-bench: recording is pinned to 'm' but turn read-only main\/2 was answered by 'fallback'/);
    expect(existsSync(stagedRoot)).toBe(false);
  });

  it("regression: a clean recording replaces the prior cassette and removes the staging root", async () => {
    const { committed, before, stagedRoot } = await record();
    expect(readFileSync(fileOf(committed)).equals(before)).toBe(false);
    expect(fileCassetteStore(committed).read("read-only", "canonical", "main", "0")?.response.text).toBe("new");
    expect(existsSync(stagedRoot)).toBe(false);
  });
});
