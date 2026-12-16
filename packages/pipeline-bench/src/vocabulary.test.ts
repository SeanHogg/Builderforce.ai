import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ModelRequest, ModelTransport } from "@builderforce/agent-run";
import { benchPrompt } from "./benchRun.test-util.js";
import { runBenchPrompt } from "./benchSuiteRunner.js";
import { CassetteMissError, createBenchModel } from "./cassette.js";
import { fileCassetteStore, memoryCassetteStore, type CassetteEntry } from "./cassetteStore.js";
import { BENCH_LANES, CANONICAL_VOCABULARY, type BenchDriver } from "./contract.js";
import shippedProfileJson from "./surfaceProfile.json";
import type { SurfaceProfile } from "./consistency.js";
import { stopTrigger } from "./stopTrigger.js";
import { recordingPlan, vocabularyOf } from "./vocabulary.js";

/** The shipped profile, read as its type: a JSON import widens `recording` to a string. */
const shippedProfile = shippedProfileJson as SurfaceProfile;

const turn = (vocabulary: string | undefined, tool: string, lane = "main"): CassetteEntry => ({
  promptId: "read-only", ...(vocabulary ? { vocabulary } : {}), lane, turn: "0", requestHashes: {},
  response: { text: "", toolCalls: [{ id: "c1", name: tool, arguments: "{}" }], finishReason: "tool_calls" },
});
const ask: ModelRequest = { messages: [{ role: "user", content: "go" }] };
const profile = { surfaces: { cloud: { ownOperations: [], allowedHelpers: [] }, workforce: { ownOperations: [], allowedHelpers: [], vocabulary: "workforce" } } };

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("vocabularyOf", () => {
  it("reads the surface's vocabulary from the profile, canonical by default", () => {
    expect(vocabularyOf("workforce", profile)).toBe("workforce");
    expect(vocabularyOf("cloud", profile)).toBe(CANONICAL_VOCABULARY);
    expect(vocabularyOf("browser-worker", profile)).toBe(CANONICAL_VOCABULARY);
  });

  it("regression: the shipped profile gives the workforce its own vocabulary and every other surface the canonical one", () => {
    const surfaces = Object.keys(shippedProfile.surfaces);
    expect(Object.fromEntries(surfaces.map((s) => [s, vocabularyOf(s, shippedProfile)]))).toEqual({
      vscode: "canonical", rovr: "canonical", canvas: "canonical", cloud: "canonical", "on-prem": "canonical", workforce: "workforce", "browser-worker": "canonical",
    });
  });
});

describe("per-vocabulary cassette turns", () => {
  it("regression: a surface reads only its own vocabulary's turns, so the workforce is never handed canonical tool names", async () => {
    const store = memoryCassetteStore([turn(undefined, "list_files"), turn("workforce", "env_fs_list")]);
    const cloud = await createBenchModel({ mode: "replay", promptId: "read-only", surface: "cloud", store }).decorateTransport().complete(ask);
    const workforce = await createBenchModel({ mode: "replay", promptId: "read-only", surface: "workforce", store, vocabulary: "workforce" }).decorateTransport().complete(ask);
    expect(cloud.toolCalls?.[0]?.name).toBe("list_files");
    expect(workforce.toolCalls?.[0]?.name).toBe("env_fs_list");
  });

  it("regression: a missing turn names the vocabulary it was looked up in", async () => {
    const store = memoryCassetteStore([turn(undefined, "list_files")]);
    const model = createBenchModel({ mode: "replay", promptId: "read-only", surface: "workforce", store, vocabulary: "workforce" });
    const miss = await model.decorateTransport().complete(ask).catch((e: unknown) => e);
    expect(miss).toBeInstanceOf(CassetteMissError);
    expect((miss as CassetteMissError).vocabulary).toBe("workforce");
    expect((miss as Error).message).toMatch(/workforce vocabulary/);
  });

  it("regression: a recording is written under the surface's vocabulary and leaves the other vocabularies alone", async () => {
    const store = memoryCassetteStore([turn(undefined, "list_files")]);
    const inner: ModelTransport = { complete: async () => ({ content: "", toolCalls: [{ id: "w1", name: "env_fs_list", arguments: "{}" }], model: "pin" }) };
    await createBenchModel({ mode: "record", promptId: "read-only", surface: "workforce", store, pin: "pin", vocabulary: "workforce" }).decorateTransport(inner).complete(ask);
    expect(store.entries().map((e) => `${e.vocabulary ?? CANONICAL_VOCABULARY}:${e.response.toolCalls[0]!.name}`)).toEqual(["canonical:list_files", "workforce:env_fs_list"]);
  });

  it("regression: a child lane keeps the run's vocabulary, through the Stop trigger too", async () => {
    const store = memoryCassetteStore([turn("workforce", "env_fs_read", BENCH_LANES.child(0))]);
    const model = createBenchModel({ mode: "replay", promptId: "read-only", surface: "workforce", store, vocabulary: "workforce" });
    const wrapped = stopTrigger(model, { afterToolCalls: 5 }, new AbortController()).model;
    expect(wrapped.vocabulary).toBe("workforce");
    const child = wrapped.forLane(BENCH_LANES.child(0));
    expect(child.vocabulary).toBe("workforce");
    expect((await child.decorateTransport().complete(ask)).toolCalls?.[0]?.name).toBe("env_fs_read");
  });

  it("regression: the real-model path (no inner) records under the run's vocabulary on a child lane", async () => {
    const store = memoryCassetteStore();
    const realModel = (): ModelTransport => ({ complete: async () => ({ content: "done", model: "pin" }) });
    const model = createBenchModel({ mode: "record", promptId: "read-only", surface: "workforce", store, pin: "pin", vocabulary: "workforce", realModel });
    await model.forLane(BENCH_LANES.child(1)).decorateTransport().complete(ask);
    expect(store.entries().map((e) => `${e.vocabulary}/${e.lane}/${e.turn}`)).toEqual(["workforce/child:1/0"]);
  });

  it("regression: runBenchPrompt hands the driver a model in the surface's vocabulary", async () => {
    const store = memoryCassetteStore([turn("workforce", "env_fs_list")]);
    let seen: string | undefined;
    const driver: BenchDriver = {
      surface: "workforce",
      start: async (_prompt, model) => {
        seen = model.vocabulary;
        await model.decorateTransport().complete(ask);
        throw new Error("stop here");
      },
    };
    const record = await runBenchPrompt("workforce", driver, benchPrompt(), { mode: "replay", vocabulary: "workforce" }, store);
    expect(seen).toBe("workforce");
    expect(record.drift.map((d) => d.turn)).toEqual(["main/0"]);
  });

  it("regression: on disk a turn is cassettes/<prompt>/<vocabulary>/<lane>/<ordinal>.json, each vocabulary in its own directory", () => {
    const root = mkdtempSync(join(tmpdir(), "bench-vocabulary-"));
    dirs.push(root);
    const store = fileCassetteStore(root);
    store.write(turn(undefined, "list_files"));
    store.write(turn("workforce", "env_fs_list", BENCH_LANES.child(0)));
    expect(existsSync(join(root, "read-only", "canonical", "main", "0.json"))).toBe(true);
    expect(existsSync(join(root, "read-only", "workforce", "child_0", "0.json"))).toBe(true);
    expect(store.read("read-only", "canonical", "main", "0")?.response.toolCalls[0]?.name).toBe("list_files");
    expect(store.read("read-only", "workforce", BENCH_LANES.child(0), "0")?.response.toolCalls[0]?.name).toBe("env_fs_list");
  });
});

describe("recordingPlan", () => {
  const known = ["vscode", "cloud", "on-prem", "workforce"];
  const prompts = [benchPrompt({ id: "read-only", surfaces: ["vscode", "cloud", "on-prem", "workforce"] }), benchPrompt({ id: "greeting", surfaces: "all" })];
  const profileOf = { surfaces: { ...profile.surfaces, vscode: { ownOperations: [], allowedHelpers: [] }, "on-prem": { ownOperations: [], allowedHelpers: [] } } };

  it("replaces a vocabulary group only when all of its surfaces that run the prompt are selected, naming those surfaces", () => {
    expect(recordingPlan(prompts, known, ["workforce"], profileOf)).toEqual({
      replace: [{ promptId: "read-only", vocabulary: "workforce", surfaces: ["workforce"] }, { promptId: "greeting", vocabulary: "workforce", surfaces: ["workforce"] }], partial: [],
    });
    expect(recordingPlan(prompts, known, known, profileOf).replace).toHaveLength(4);
  });

  it("regression: a selection covering a vocabulary group only in part is refused, never replaced", () => {
    const plan = recordingPlan(prompts, known, ["cloud"], profileOf);
    expect(plan.replace).toEqual([]);
    expect(plan.partial).toEqual([
      "read-only (canonical vocabulary): selected cloud, not vscode, on-prem",
      "greeting (canonical vocabulary): selected cloud, not vscode, on-prem",
    ]);
  });

  it("narrows each group to the surfaces that run the prompt", () => {
    const narrow = [benchPrompt({ id: "single-edit", surfaces: ["vscode", "cloud"] })];
    expect(recordingPlan(narrow, known, ["vscode", "cloud"], profileOf)).toEqual({ replace: [{ promptId: "single-edit", vocabulary: "canonical", surfaces: ["vscode", "cloud"] }], partial: [] });
  });
});
