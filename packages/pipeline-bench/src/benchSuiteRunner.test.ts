import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { benchPrompt, benchRun, spans } from "./benchRun.test-util.js";
import { CASSETTE_DIR, DEFAULT_RUNS, SUITE_DIR, benchSuiteEnv, defineBenchSuite, promptsFor, recordPath, runBenchPrompt, writeRecord } from "./benchSuiteRunner.js";
import { memoryCassetteStore } from "./cassetteStore.js";
import type { BenchDriver } from "./contract.js";
import { loadSuite } from "./suite.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("benchSuiteEnv", () => {
  it("defaults to replay, 5 runs and this package's cassettes, and is off without an output dir", () => {
    const env = benchSuiteEnv({});
    expect(env).toEqual({ runs: DEFAULT_RUNS, mode: "replay", cassettes: CASSETTE_DIR });
  });

  it("reads every setting from the environment", () => {
    expect(benchSuiteEnv({ PIPELINE_BENCH_OUT: "/o", PIPELINE_BENCH_RUNS: "2", PIPELINE_BENCH_MODE: "record", PIPELINE_BENCH_CASSETTES: "/c", PIPELINE_BENCH_PROMPTS: "a, b", PIPELINE_BENCH_MODEL: "m" }))
      .toEqual({ out: "/o", runs: 2, mode: "record", cassettes: "/c", prompts: ["a", "b"], pin: "m" });
  });

  it("refuses a bad mode or run count", () => {
    expect(() => benchSuiteEnv({ PIPELINE_BENCH_MODE: "fast" })).toThrow(/MODE/);
    expect(() => benchSuiteEnv({ PIPELINE_BENCH_RUNS: "0" })).toThrow(/RUNS/);
  });
});

describe("promptsFor", () => {
  it("keeps the prompts that run on the surface, narrowed to the selected ids", () => {
    const prompts = [benchPrompt({ id: "a" }), benchPrompt({ id: "b", surfaces: ["cloud"] }), benchPrompt({ id: "c" })];
    expect(promptsFor("vscode", prompts).map((p) => p.id)).toEqual(["a", "c"]);
    expect(promptsFor("cloud", prompts, ["b"]).map((p) => p.id)).toEqual(["b"]);
  });

  it("covers the whole shipped suite on every surface", () => {
    const suite = loadSuite(SUITE_DIR);
    expect(suite).toHaveLength(8);
    // memory-recall names its own surfaces (cloud and workforce: the drivers that seed a prompt's memory); vscode runs every other prompt.
    expect(promptsFor("vscode", suite).map((p) => p.id)).toEqual(suite.map((p) => p.id).filter((id) => id !== "memory-recall"));
  });
});

describe("runBenchPrompt", () => {
  it("hands the driver a bench model and returns its run with the model's request drift", async () => {
    const store = memoryCassetteStore([{ promptId: "read-only", lane: "main", turn: "0", requestHashes: {}, response: { text: "hi", toolCalls: [], finishReason: "stop" } }]);
    const driver: BenchDriver = {
      surface: "cloud",
      start: async (prompt, model) => {
        await model.decorateTransport().complete({ messages: [{ role: "user", content: prompt.prompt }] });
        return benchRun();
      },
    };
    const record = await runBenchPrompt("cloud", driver, benchPrompt(), { mode: "replay" }, store);
    expect(record.run.outcomeText).toBe("Hello! Done.");
    expect(record.drift).toHaveLength(1);
  });

  it("regression: a driver that throws is recorded as a failed run, not lost", async () => {
    const driver: BenchDriver = { surface: "cloud", start: async () => { throw new Error("no host"); } };
    const record = await runBenchPrompt("cloud", driver, benchPrompt(), { mode: "replay" }, memoryCassetteStore());
    expect(record.run).toMatchObject({ surface: "cloud", promptId: "read-only", error: "no host" });
  });
});

describe("runBenchPrompt — Stop", () => {
  const toolTurns = ["0", "1", "2"].map((turn) => ({
    promptId: "stop-midrun", lane: "main", turn, requestHashes: {},
    response: { text: "", toolCalls: [{ id: `c${turn}`, name: "read_file", arguments: "{}" }], finishReason: "tool_calls" },
  }));
  /** A driver that keeps asking the model, one tool per turn, until its signal is aborted, then reports the run as stopped. */
  const loopingDriver = (seen: { abortedAt?: number }): BenchDriver => ({
    surface: "cloud",
    start: async (_prompt, model, signal) => {
      const transport = model.decorateTransport();
      const toolCalls: { ordinal: number; name: string }[] = [];
      for (let turn = 0; turn < 3 && !signal.aborted; turn += 1) {
        try {
          const answer = await transport.complete({ messages: [{ role: "user", content: "go" }] }, signal);
          for (const call of answer.toolCalls ?? []) toolCalls.push({ ordinal: toolCalls.length, name: call.name });
        } catch { seen.abortedAt = turn; }
      }
      return benchRun({ promptId: "stop-midrun", toolCalls, workflow: spans([["finish", "user_stop", 5]]) });
    },
  });

  it("regression: the stop prompt aborts after N tool calls and no model request follows the abort", async () => {
    const seen: { abortedAt?: number } = {};
    const prompt = benchPrompt({ id: "stop-midrun", accept: {}, expect: {}, stop: { afterToolCalls: 1 } });
    const record = await runBenchPrompt("cloud", loopingDriver(seen), prompt, { mode: "replay" }, memoryCassetteStore(toolTurns));
    expect(seen.abortedAt).toBe(1);
    expect(record.stop).toEqual({ aborted: true, toolCallsAtAbort: 1, requestsAfterAbort: 0 });
    expect(record.run.toolCalls).toHaveLength(1);
    expect(record.drift).toHaveLength(1);
  });

  it("regression: a prompt without stop is never aborted", async () => {
    const seen: { abortedAt?: number } = {};
    const record = await runBenchPrompt("cloud", loopingDriver(seen), benchPrompt({ id: "stop-midrun" }), { mode: "replay" }, memoryCassetteStore(toolTurns));
    expect(seen.abortedAt).toBeUndefined();
    expect(record.stop).toBeUndefined();
    expect(record.run.toolCalls).toHaveLength(3);
  });
});

describe("defineBenchSuite", () => {
  const fakeApi = () => {
    const suites: { name: string; enabled: boolean }[] = [];
    const tests: string[] = [];
    return {
      suites, tests,
      api: {
        describe: { runIf: (enabled: boolean) => (name: string, factory: () => void) => { suites.push({ name, enabled }); factory(); } },
        it: (name: string) => { tests.push(name); },
      },
    };
  };
  const driver: BenchDriver = { surface: "cloud", start: async () => benchRun() };

  it("registers one test per applicable prompt per run when an output dir is set", () => {
    const { api, suites, tests } = fakeApi();
    defineBenchSuite("cloud", () => driver, api, { out: "/o", runs: 2, mode: "replay", cassettes: "/c", prompts: ["greeting", "read-only"] });
    expect(suites).toEqual([{ name: "pipeline bench: cloud", enabled: true }]);
    expect(tests).toEqual(["greeting #0", "greeting #1", "read-only #0", "read-only #1"]);
  });

  it("regression: a normal vitest run (no output dir) skips the suite and registers no test", () => {
    const { api, suites, tests } = fakeApi();
    defineBenchSuite("cloud", () => driver, api, { runs: 5, mode: "replay", cassettes: "/c" });
    expect(suites[0]?.enabled).toBe(false);
    expect(tests).toEqual([]);
  });
});

describe("writeRecord", () => {
  it("writes <out>/<surface>/<prompt>/<n>.json", () => {
    const out = mkdtempSync(join(tmpdir(), "bench-out-"));
    dirs.push(out);
    writeRecord(out, "cloud", "read-only", 3, { run: benchRun(), drift: [] });
    expect(JSON.parse(readFileSync(recordPath(out, "cloud", "read-only", 3), "utf8")).run.surface).toBe("cloud");
  });
});
