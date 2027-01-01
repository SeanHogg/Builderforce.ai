import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  artifactDigest,
  isEvaluationRecord,
  splitOf,
  type ArtifactFormat,
  type ArtifactManifest,
  type DatasetRow,
} from "@builderforce/model-artifact";
import type { StudioLocalEvalRequest } from "@builderforce/model-studio/host/engines";
import {
  tenantCatalogRows,
  type EngineFitReport,
  type LocalCatalogModel,
  type TenantArtifactListing,
} from "@seanhogg/builderforce-local-inference";
import {
  EVALUATION_MIN_ARM_ROWS,
  EVALUATION_MIN_ROUGEL_MARGIN,
  LOCAL_EVALUATOR_VERSION,
  LOCAL_EVAL_MAX_TOKENS,
  LOCAL_EVAL_TEMPERATURE,
  createBfiEvalEngine,
  createLocalModelEvaluator,
  evalPromptText,
  normalizedRowContentKey,
  renderEvalPrompt,
  retrievalExamples,
  type BfiEngineLike,
  type EvalModelSource,
  type LocalEvalEngine,
  type LocalModelEvaluatorDeps,
} from "./localEvaluator";

/**
 * The P1 local evaluation loop with fake engines and a fake store: record validation, the
 * (normalized) overlap refusal, the PAIRED base/candidate metrics with the retrieval controls, the
 * decision floor and margin, download failures, the memory coexistence check, single-flight and
 * abort, and the record's identity pin — deterministic, no native addon, no files.
 */

const nodeSha256 = async (bytes: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(createHash("sha256").update(bytes).digest());

const BASE: TenantArtifactListing = { id: "base1", format: "gguf", architecture: "qwen3", files: [{ path: "model.gguf", bytes: 1000 }] };
const LORA: TenantArtifactListing = {
  id: "lora1",
  format: "lora-adapter",
  baseArtifactId: "base1",
  architecture: "qwen3",
  files: [{ path: "adapter_model.safetensors", bytes: 40 }, { path: "adapter_config.json", bytes: 7 }],
};
const FT: TenantArtifactListing = { id: "ft1", format: "gguf", architecture: "qwen3", files: [{ path: "model.gguf", bytes: 1100 }] };

const ROWS = tenantCatalogRows([BASE, LORA, FT]);
const rowOf = (artifactId: string): LocalCatalogModel => ROWS.find((row) => row.source.kind === "tenant" && row.source.artifactId === artifactId)!;

function manifestOf(listing: TenantArtifactListing): ArtifactManifest {
  return {
    id: listing.id,
    tenantId: 7,
    format: listing.format as ArtifactFormat,
    architecture: "qwen3",
    files: listing.files.map((file, i) => ({ ...file, sha256: String(i + 1).padStart(2, "0").repeat(32) })),
    license: "apache-2.0",
    provenance: {},
  };
}
const MANIFESTS = new Map([BASE, LORA, FT].map((listing) => [listing.id, manifestOf(listing)]));

const SEED = "eval-seed";
const RATIO = 0.5;
/** Held-out and training rows under (SEED, RATIO), so the evaluator's own split check passes. */
const ALL: DatasetRow[] = Array.from({ length: 24 }, (_, i) => ({ instruction: `question ${i}`, output: `answer ${i}` }));
// 14 rows split to eval under this seed — the decision's paired floor (10) can be met.
const EVAL_ROWS = ALL.filter((row) => splitOf(row, SEED, RATIO) === "eval");
const TRAIN_ROWS = ALL.filter((row) => splitOf(row, SEED, RATIO) === "train").slice(0, 6);

/** The engine's fit plan of a downloaded file (`BfiEngine.fit`), faked. */
const fitPlan = (over: Partial<EngineFitReport> = {}): EngineFitReport => ({
  device: "cpu",
  architecture: "qwen3",
  fits: true,
  needBytes: 100,
  budgetBytes: 200,
  contextTokens: 4096,
  breakdown: { weightsBytes: 60, kvCacheBytes: 20, recurrentStateBytes: 0, workingSetBytes: 20, stepBytes: 0 },
  ...over,
});

/** What the fake engine answers, per arm tag, prompt and loaded model path. */
type Script = (tag: string, prompt: string, path?: string) => string | Error;

function fakeStore(options: { ready?: boolean; failDownload?: boolean } = {}) {
  const downloads: string[] = [];
  const ready = options.ready !== false;
  return {
    downloads,
    status: vi.fn(async () => (ready ? ("ready" as const) : ("absent" as const))),
    download: vi.fn(async (ref: string) => {
      downloads.push(ref);
      if (options.failDownload) throw new Error("network down");
    }),
    open: vi.fn(async (ref: string): Promise<EvalModelSource> => {
      const empty = () => new ReadableStream<Uint8Array>({ start: (controller) => controller.close() });
      return {
        stream: empty(),
        bytes: 1000,
        path: `/store/${ref}`,
        ...(ref.includes("lora")
          ? { loraAdapter: { chunks: empty(), totalBytes: 40, config: { r: 8 }, architecture: "qwen3" } }
          : {}),
      };
    }),
  };
}

function fakeEngine(script: Script) {
  const loads: Array<{ path?: string; adapter: boolean }> = [];
  let current: { path?: string; adapter: boolean } | undefined;
  const engine: LocalEvalEngine = {
    load: vi.fn(async (model: EvalModelSource) => {
      current = { path: model.path, adapter: model.loraAdapter !== undefined };
      loads.push(current);
      return { backend: "cpu" };
    }),
    generate: vi.fn(async (prompt: string) => {
      const answer = script(current!.adapter ? "adapted" : "plain", prompt, current!.path);
      if (answer instanceof Error) throw answer;
      return { text: answer, ttftMs: 10, decodeTokensPerSec: 20 };
    }),
    unload: vi.fn(),
    dispose: vi.fn(),
  };
  return { engine, loads };
}

async function requestFor(artifactId: string, baseArtifactId?: string | null): Promise<StudioLocalEvalRequest> {
  return {
    jobId: "job-1",
    artifactId,
    baseArtifactId: baseArtifactId ?? null,
    datasetId: "ds-1",
    datasetDigest: "d".repeat(64),
    seed: SEED,
    evalRatio: RATIO,
    evalRows: EVAL_ROWS,
    trainRows: TRAIN_ROWS,
    engine: "bfi",
    artifactDigest: await artifactDigest(MANIFESTS.get(artifactId)!, nodeSha256),
    traceId: "t".repeat(32),
  };
}

function deps(store: ReturnType<typeof fakeStore>, engine: LocalEvalEngine | null, extra: Partial<LocalModelEvaluatorDeps> = {}): LocalModelEvaluatorDeps {
  return {
    store,
    rows: () => ROWS,
    manifestOf: (artifactId) => MANIFESTS.get(artifactId),
    engine: async () => engine,
    // Every row fits: the memory coexistence check passes unless a test says otherwise.
    fitReports: async () => Object.fromEntries(ROWS.map((row) => [row.ref, fitPlan()])),
    engineVersion: () => "2026.12.1",
    now: () => 1_700_000_000_000,
    ...extra,
  };
}

/** The adapter wins: it answers every row exactly, the base and retrieval answers miss. */
const adaptedWins: Script = (tag, prompt) => {
  const row = EVAL_ROWS.find((r) => prompt === renderEvalPrompt(r) || prompt.endsWith(`Q: ${evalPromptText(r)}\nA:`));
  if (tag === "adapted" && row) return row.output;
  return "something else";
};

describe("createLocalModelEvaluator", () => {
  it("scores base and adapted on identical prompts, with retrieval and combined controls", async () => {
    const store = fakeStore();
    const { engine, loads } = fakeEngine(adaptedWins);
    const outcome = await createLocalModelEvaluator(deps(store, engine)).evaluate(await requestFor("lora1", "base1"));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    // Every arm ran on the store's own opens, in a fixed order: base, candidate, retrieval, combined.
    expect(loads).toEqual([
      { path: `/store/${rowOf("base1").ref}`, adapter: false },
      { path: `/store/${rowOf("lora1").ref}`, adapter: true },
      { path: `/store/${rowOf("base1").ref}`, adapter: false },
      { path: `/store/${rowOf("lora1").ref}`, adapter: true },
    ]);
    expect(engine.dispose).toHaveBeenCalled();

    const { record, post } = outcome;
    expect(isEvaluationRecord(record)).toBe(true);
    expect(record.artifactId).toBe("lora1");
    expect(record.adapterArtifactId).toBe("lora1");
    expect(record.baseArtifactId).toBe("base1");
    expect(record.adapterDigest).toBe(record.artifactDigest);
    expect(record.baseDigest).toBe(await artifactDigest(MANIFESTS.get("base1")!, nodeSha256));
    expect(record.engineVersion).toBe("2026.12.1");
    expect(record.evaluatorVersion).toBe(LOCAL_EVALUATOR_VERSION);
    expect(Object.keys(record.arms).sort()).toEqual(["base", "candidate", "combined", "retrieval"]);
    expect(record.arms.candidate!.rows).toBe(EVAL_ROWS.length);
    expect(record.arms.candidate!.exact).toBe(1);
    expect(record.arms.candidate!.rougeL).toBe(1);
    expect(record.arms.base!.exact).toBe(0);
    expect(record.arms.retrieval!.exact).toBe(0);
    expect(record.counts).toEqual({ functionalPasses: EVAL_ROWS.length, lostPasses: 0, failures: 0 });
    expect(record.decision).toBe("beats-controls");
    // The decision's floor and margin, the rows it paired over, and the decoding are pinned on the record.
    expect(record.decisionLimits).toEqual({
      minRows: EVALUATION_MIN_ARM_ROWS,
      minRougeLMargin: EVALUATION_MIN_ROUGEL_MARGIN,
      pairedRows: EVAL_ROWS.length,
    });
    expect(record.generation).toEqual({ temperature: LOCAL_EVAL_TEMPERATURE, maxTokens: LOCAL_EVAL_MAX_TOKENS });
    expect(record.arms.candidate!.memoryBytes).toBe(1040);

    // The posted summary is the candidate arm's account, over the artifact's own digest.
    expect(post.datasetId).toBe("ds-1");
    expect(post.summary).toEqual({
      rows: EVAL_ROWS.length,
      metrics: { exact: 1, rougeL: 1 },
      scored: true,
      engine: "bfi",
      artifactDigest: record.artifactDigest,
    });
    expect(post.rowScores).toHaveLength(EVAL_ROWS.length);
    expect(post.transcriptDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(post.timing).toMatchObject({ loadMs: 0, latencyP50Ms: 10, tokensPerSec: 20 });
  });

  it("averages the comparison arms over the rows EVERY one answered (paired means)", async () => {
    // The base FAILS row 3 outright; the candidate answers it, wrongly. Row 3 leaves every mean:
    // the candidate's exact is 13/13 = 1 over the paired rows, while its own pass count stays 13/14.
    const pairedScript: Script = (tag, prompt) => {
      if (tag === "adapted") {
        const row = EVAL_ROWS.find((r) => prompt === renderEvalPrompt(r) || prompt.endsWith(`Q: ${evalPromptText(r)}\nA:`));
        if (!row) return "miss";
        return prompt === renderEvalPrompt(EVAL_ROWS[3]!) ? "miss" : row.output;
      }
      if (prompt === renderEvalPrompt(EVAL_ROWS[3]!)) return new Error("base decode blew up");
      return "miss";
    };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(pairedScript).engine)).evaluate(await requestFor("lora1", "base1"));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.record.arms.candidate!.rows).toBe(EVAL_ROWS.length);
    expect(outcome.record.arms.candidate!.passes).toBe(EVAL_ROWS.length - 1);
    expect(outcome.record.arms.candidate!.exact).toBe(1);
    expect(outcome.record.arms.candidate!.rougeL).toBe(1);
    expect(outcome.record.arms.base!.rows).toBe(EVAL_ROWS.length - 1);
    expect(outcome.record.arms.base!.exact).toBe(0);
    expect(outcome.record.decisionLimits!.pairedRows).toBe(EVAL_ROWS.length - 1);
    expect(outcome.record.counts).toEqual({ functionalPasses: EVAL_ROWS.length - 1, lostPasses: 0, failures: 0 });
    expect(outcome.record.decision).toBe("beats-controls");
    expect(isEvaluationRecord(outcome.record)).toBe(true);
  });

  it("refuses the win under the paired-rows floor, however wide the margin", async () => {
    const request = { ...(await requestFor("lora1", "base1")), evalRows: EVAL_ROWS.slice(0, EVALUATION_MIN_ARM_ROWS - 2) };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(adaptedWins).engine)).evaluate(request);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.record.arms.candidate!.rougeL).toBe(1);
    expect(outcome.record.decisionLimits).toEqual({
      minRows: EVALUATION_MIN_ARM_ROWS,
      minRougeLMargin: EVALUATION_MIN_ROUGEL_MARGIN,
      pairedRows: EVALUATION_MIN_ARM_ROWS - 2,
    });
    expect(outcome.record.decision).toBe("does-not-beat-controls");
    expect(isEvaluationRecord(outcome.record)).toBe(true);
  });

  it("counts lost passes and refuses the promotion when the base wins", async () => {
    const baseWins: Script = (tag, prompt) => {
      const row = EVAL_ROWS.find((r) => prompt === renderEvalPrompt(r) || prompt.endsWith(`Q: ${evalPromptText(r)}\nA:`));
      return tag === "plain" && row ? row.output : "degraded answer";
    };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(baseWins).engine)).evaluate(await requestFor("lora1", "base1"));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.record.counts.functionalPasses).toBe(0);
    expect(outcome.record.counts.lostPasses).toBe(EVAL_ROWS.length);
    expect(outcome.record.arms.base!.passes).toBe(EVAL_ROWS.length);
    expect(outcome.record.decision).toBe("does-not-beat-controls");
    expect(isEvaluationRecord(outcome.record)).toBe(true);
  });

  it("counts a lost pass only where the base passed and the candidate did not", async () => {
    // The base passes the first two rows; the candidate passes one of those and one the base failed.
    const mixed: Script = (tag, prompt) => {
      const row = EVAL_ROWS.find((r) => prompt === renderEvalPrompt(r) || prompt.endsWith(`Q: ${evalPromptText(r)}\nA:`));
      if (!row) return "off";
      const index = EVAL_ROWS.indexOf(row);
      if (tag === "plain") return index < 2 ? row.output : "miss";
      return index === 1 || index === 2 ? row.output : "miss";
    };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(mixed).engine)).evaluate(await requestFor("lora1", "base1"));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.record.counts.functionalPasses).toBe(2);
    expect(outcome.record.counts.lostPasses).toBe(1);
  });

  it("counts row failures honestly — and a candidate failure blocks the win, whatever the margin", async () => {
    const flaky: Script = (tag, prompt) => {
      if (tag !== "adapted") return "miss";
      const row = EVAL_ROWS.find((r) => prompt === renderEvalPrompt(r));
      if (!row) return "miss";
      if (row === EVAL_ROWS[0]) return new Error("decode blew up");
      return row.output;
    };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(flaky).engine)).evaluate(await requestFor("lora1", "base1"));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.record.counts.failures).toBe(1);
    expect(outcome.record.arms.candidate!.rows).toBe(EVAL_ROWS.length - 1);
    expect(outcome.record.counts.functionalPasses).toBe(EVAL_ROWS.length - 1);
    // The candidate's paired rougeL is 1 against 0 — and still no win: a failure blocks it.
    expect(outcome.record.arms.candidate!.rougeL).toBe(1);
    expect(outcome.record.decision).toBe("does-not-beat-controls");
    expect(outcome.post.summary.rows).toBe(EVAL_ROWS.length - 1);
    expect(outcome.post.rowScores).toHaveLength(EVAL_ROWS.length - 1);
    expect(isEvaluationRecord(outcome.record)).toBe(true);
    // The post carries the run's full record: the server keeps the summary now and can keep the record later.
    expect(outcome.post.record).toBe(outcome.record);
  });

  it("refuses the win when the retrieval control could not load (a missing control is not a win)", async () => {
    const report = vi.fn();
    const store = fakeStore();
    // The base arm opens first; the retrieval arm's SECOND open of the same ref fails.
    let baseOpens = 0;
    store.open.mockImplementation(async (ref: string): Promise<EvalModelSource> => {
      if (ref === rowOf("base1").ref) {
        baseOpens += 1;
        if (baseOpens === 2) throw new Error("base reload blew up");
      }
      const empty = () => new ReadableStream<Uint8Array>({ start: (controller) => controller.close() });
      return {
        stream: empty(),
        bytes: 1000,
        path: `/store/${ref}`,
        ...(ref.includes("lora") ? { loraAdapter: { chunks: empty(), totalBytes: 40, config: {} } } : {}),
      };
    });
    const outcome = await createLocalModelEvaluator(deps(store, fakeEngine(adaptedWins).engine, { report })).evaluate(await requestFor("lora1", "base1"));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(Object.keys(outcome.record.arms).sort()).toEqual(["base", "candidate", "combined"]);
    expect(outcome.record.decision).toBe("does-not-beat-controls");
    expect(report).toHaveBeenCalledWith(expect.stringContaining("base reload blew up"));
    expect(isEvaluationRecord(outcome.record)).toBe(true);
  });

  it("refuses a held-out row whose content also sits in the training rows", async () => {
    const request = { ...(await requestFor("lora1", "base1")), trainRows: [...TRAIN_ROWS, EVAL_ROWS[0]!] };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(adaptedWins).engine)).evaluate(request);
    expect(outcome).toMatchObject({ ok: false, code: "eval_overlap" });
  });

  it("refuses a held-out row that merely re-cases, re-spaces and re-punctuates a training row", async () => {
    // EVAL_ROWS[0] is { instruction: "question 0", output: "answer 0" } — the same content, disguised.
    const disguised: DatasetRow = { instruction: "QUESTION   0!!", output: "Answer 0 " };
    const request = { ...(await requestFor("lora1", "base1")), trainRows: [...TRAIN_ROWS, disguised] };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(adaptedWins).engine)).evaluate(request);
    expect(outcome).toMatchObject({ ok: false, code: "eval_overlap" });
  });

  it("refuses a held-out row that does not split to eval under the dataset's seed", async () => {
    const request = { ...(await requestFor("lora1", "base1")), evalRows: [...EVAL_ROWS, TRAIN_ROWS[0]!] };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(adaptedWins).engine)).evaluate(request);
    expect(outcome).toMatchObject({ ok: false, code: "eval_overlap" });
  });

  it("refuses when the artifact's digest is not the server's", async () => {
    const request = { ...(await requestFor("lora1", "base1")), artifactDigest: "0".repeat(64) };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(adaptedWins).engine)).evaluate(request);
    expect(outcome).toMatchObject({ ok: false, code: "digest_mismatch" });
  });

  it("refuses an artifact the listing has no row or manifest for", async () => {
    const request = await requestFor("lora1", "base1");
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(adaptedWins).engine, { rows: () => ROWS.filter((row) => row !== rowOf("lora1")) })).evaluate(request);
    expect(outcome).toMatchObject({ ok: false, code: "artifact_unknown" });
  });

  it("rejects the record when the requested base is not the base the comparison ran", async () => {
    // The adapter's own base is base1; a request naming ft1 must not be recorded as ran.
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(adaptedWins).engine)).evaluate(await requestFor("lora1", "ft1"));
    expect(outcome).toMatchObject({ ok: false, code: "record_invalid" });
    if (!outcome.ok) expect(outcome.detail).toContain("ft1");
  });

  it("downloads what is not cached — and a failed download ends the run before the engine is asked", async () => {
    const store = fakeStore({ ready: false });
    const { engine } = fakeEngine(adaptedWins);
    const outcome = await createLocalModelEvaluator(deps(store, engine)).evaluate(await requestFor("lora1", "base1"));
    expect(outcome.ok).toBe(true);
    expect(store.downloads).toEqual([rowOf("lora1").ref, rowOf("base1").ref]);

    const broken = fakeStore({ ready: false, failDownload: true });
    const spy = fakeEngine(adaptedWins);
    const failed = await createLocalModelEvaluator(deps(broken, spy.engine)).evaluate(await requestFor("lora1", "base1"));
    expect(failed).toMatchObject({ ok: false, code: "download_failed", detail: "network down" });
    expect(spy.engine.load).not.toHaveBeenCalled();
  });

  it("the run's signal reaches the downloads", async () => {
    const store = fakeStore({ ready: false });
    const controller = new AbortController();
    const outcome = await createLocalModelEvaluator(deps(store, fakeEngine(adaptedWins).engine)).evaluate(await requestFor("lora1", "base1"), controller.signal);
    expect(outcome.ok).toBe(true);
    expect(store.download).toHaveBeenCalledWith(rowOf("lora1").ref, undefined, controller.signal);
    expect(store.download).toHaveBeenCalledWith(rowOf("base1").ref, undefined, controller.signal);
  });

  it("an already-aborted signal cancels the run before anything is read — the engine is never created", async () => {
    const engineFactory = vi.fn(async () => fakeEngine(adaptedWins).engine);
    const controller = new AbortController();
    controller.abort();
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), null, { engine: engineFactory })).evaluate(await requestFor("lora1", "base1"), controller.signal);
    expect(outcome).toEqual({ ok: false, code: "cancelled" });
    expect(engineFactory).not.toHaveBeenCalled();
  });

  it("an abort mid-run cancels: the arms stop, the engine is disposed, nothing is recorded or posted", async () => {
    const controller = new AbortController();
    const aborting: Script = (tag) => {
      if (tag === "adapted") controller.abort();
      return "x";
    };
    const spy = fakeEngine(aborting);
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), spy.engine)).evaluate(await requestFor("lora1", "base1"), controller.signal);
    expect(outcome).toEqual({ ok: false, code: "cancelled" });
    expect(spy.engine.dispose).toHaveBeenCalled();
  });

  it("runs one evaluation at a time: a second request is refused busy, the next after runs", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { engine } = fakeEngine(adaptedWins);
    const inner = engine.generate;
    engine.generate = vi.fn(async (prompt: string, maxTokens: number, signal?: AbortSignal) => {
      await gate;
      return inner(prompt, maxTokens, signal);
    });
    const evaluator = createLocalModelEvaluator(deps(fakeStore(), engine));
    const request = await requestFor("lora1", "base1");

    const first = evaluator.evaluate(request);
    const second = await evaluator.evaluate(request);
    expect(second).toMatchObject({ ok: false, code: "busy" });

    release();
    const firstOutcome = await first;
    expect(firstOutcome.ok).toBe(true);
    const third = await evaluator.evaluate(request);
    expect(third.ok).toBe(true);
  });

  it("refuses memory_unavailable when the engine's fit plans are missing — before the engine is created", async () => {
    const engineFactory = vi.fn(async () => fakeEngine(adaptedWins).engine);
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), null, { engine: engineFactory, fitReports: async () => ({}) })).evaluate(await requestFor("lora1", "base1"));
    expect(outcome).toMatchObject({ ok: false, code: "memory_unavailable" });
    expect(engineFactory).not.toHaveBeenCalled();
  });

  it("refuses memory_exceeded when two GGUFs do not fit the budget together", async () => {
    const reports = {
      [rowOf("ft1").ref]: fitPlan({ needBytes: 3_000_000_000, budgetBytes: 8_000_000_000 }),
      [rowOf("base1").ref]: fitPlan({ needBytes: 6_000_000_000, budgetBytes: 8_000_000_000 }),
    };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(adaptedWins).engine, { fitReports: async () => reports })).evaluate(await requestFor("ft1", "base1"));
    expect(outcome).toMatchObject({ ok: false, code: "memory_exceeded" });
    if (!outcome.ok) expect(outcome.detail).toContain("9000000000");
  });

  it("an adapter's fit plan already prices the base it merges over — the base is not counted twice", async () => {
    // Summed, the two reports would exceed the budget; the adapter's plan alone is the requirement.
    const reports = {
      [rowOf("lora1").ref]: fitPlan({ needBytes: 7_000_000_000, budgetBytes: 8_000_000_000 }),
      [rowOf("base1").ref]: fitPlan({ needBytes: 5_000_000_000, budgetBytes: 8_000_000_000 }),
    };
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), fakeEngine(adaptedWins).engine, { fitReports: async () => reports })).evaluate(await requestFor("lora1", "base1"));
    expect(outcome.ok).toBe(true);
  });

  it("refuses when the host has no native engine", async () => {
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), null)).evaluate(await requestFor("lora1", "base1"));
    expect(outcome).toMatchObject({ ok: false, code: "engine_unavailable" });
  });

  it("a candidate that cannot load ends the run; a control that cannot load is reported and skipped", async () => {
    const report = vi.fn();
    const store = fakeStore();
    store.open.mockImplementation(async (ref: string): Promise<EvalModelSource> => {
      if (ref === rowOf("lora1").ref) throw new Error("adapter_config_invalid");
      const empty = () => new ReadableStream<Uint8Array>({ start: (controller) => controller.close() });
      return { stream: empty(), bytes: 1000, path: `/store/${ref}` };
    });
    const outcome = await createLocalModelEvaluator(deps(store, fakeEngine(adaptedWins).engine, { report })).evaluate(await requestFor("lora1", "base1"));
    expect(outcome).toMatchObject({ ok: false, code: "load_failed", detail: "adapter_config_invalid" });

    // A base that cannot open takes the retrieval control with it: the candidate's account stands alone.
    const reportTwo = vi.fn();
    const storeTwo = fakeStore();
    storeTwo.open.mockImplementation(async (ref: string): Promise<EvalModelSource> => {
      if (ref === rowOf("base1").ref) throw new Error("base unreadable");
      const empty = () => new ReadableStream<Uint8Array>({ start: (controller) => controller.close() });
      return { stream: empty(), bytes: 1000, path: `/store/${ref}`, loraAdapter: { chunks: empty(), totalBytes: 40, config: {} } };
    });
    const partial = await createLocalModelEvaluator(deps(storeTwo, fakeEngine(adaptedWins).engine, { report: reportTwo })).evaluate(await requestFor("lora1", "base1"));
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;
    expect(Object.keys(partial.record.arms).sort()).toEqual(["candidate", "combined"]);
    expect(partial.record.decision).toBe("no-control");
    expect(reportTwo).toHaveBeenCalledWith(expect.stringContaining("base unreadable"));
  });

  it("a GGUF fine-tune compares against the job's base artifact and skips the adapter arms", async () => {
    const fineTunedWins: Script = (tag, prompt, path) => {
      const row = EVAL_ROWS.find((r) => prompt === renderEvalPrompt(r) || prompt.endsWith(`Q: ${evalPromptText(r)}\nA:`));
      // The fine-tuned GGUF answers directly; its base and the retrieval arm miss.
      if (path?.includes("ft1") && row && prompt === renderEvalPrompt(row)) return row.output;
      return "base miss";
    };
    const { engine, loads } = fakeEngine(fineTunedWins);
    const outcome = await createLocalModelEvaluator(deps(fakeStore(), engine)).evaluate(await requestFor("ft1", "base1"));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // Candidate (ft1) answered everything; the base arm ran over the same prompts and missed.
    expect(loads).toHaveLength(3); // base, candidate, retrieval (no combined without an adapter)
    expect(outcome.record.adapterArtifactId).toBeUndefined();
    expect(outcome.record.arms.combined).toBeUndefined();
    expect(outcome.record.baseArtifactId).toBe("base1");
    expect(outcome.record.decision).toBe("beats-controls");
    expect(isEvaluationRecord(outcome.record)).toBe(true);
  });
});

describe("normalizedRowContentKey", () => {
  it("treats re-cased, re-spaced and re-punctuated content as the same row", () => {
    expect(normalizedRowContentKey({ instruction: "QUESTION   0!!", output: "Answer 0 " }))
      .toBe(normalizedRowContentKey({ instruction: "question 0", output: "answer 0" }));
    expect(normalizedRowContentKey({ instruction: "question 0", output: "answer 0" }))
      .not.toBe(normalizedRowContentKey({ instruction: "question 1", output: "answer 0" }));
    // The input participates: same instruction and output, different input is a different row.
    expect(normalizedRowContentKey({ instruction: "q", input: "x", output: "y" }))
      .not.toBe(normalizedRowContentKey({ instruction: "q", output: "y" }));
  });
});

describe("retrievalExamples", () => {
  it("picks the training rows nearest the prompt by token overlap, deterministically", () => {
    const row: DatasetRow = { instruction: "explain alpha beta", output: "x" };
    const train: DatasetRow[] = [
      { instruction: "unrelated gamma", output: "1" },
      { instruction: "alpha beta gamma", output: "2" },
      { instruction: "alpha", output: "3" },
    ];
    const picked = retrievalExamples(row, train, 2);
    expect(picked.map((r) => r.output)).toEqual(["2", "3"]);
    expect(retrievalExamples(row, train, 2)).toEqual(picked);
    expect(retrievalExamples(row, [{ instruction: "nothing shared", output: "z" }])).toEqual([]);
  });
});

describe("createBfiEvalEngine", () => {
  it("loads through the store's opened bytes with path and adapter options, and measures one greedy turn", async () => {
    const calls: { options?: unknown } = {};
    let ticks = 0;
    const now = () => (ticks += 5);
    const bfi: BfiEngineLike = {
      backend: "cpu",
      load: vi.fn(async (_chunks, _bytes, _progress, options) => {
        calls.options = options;
        return {};
      }),
      chat: vi.fn(async (requestJson: string, onChunk: (chunk: string) => void) => {
        const request = JSON.parse(requestJson);
        expect(request).toMatchObject({ messages: [{ role: "user", content: "the prompt" }], temperature: 0, max_tokens: 7, stream: true });
        onChunk("{}");
        onChunk("{}");
        return JSON.stringify({ choices: [{ message: { content: "the answer" } }], usage: { completion_tokens: 20 } });
      }),
      unload: vi.fn(),
      dispose: vi.fn(),
    };
    const engine = createBfiEvalEngine(bfi, now);
    const chunks = new ReadableStream<Uint8Array>({ start: (controller) => controller.close() });
    const adapter = { chunks, totalBytes: 40, config: { r: 8 } };
    const loaded = await engine.load({ stream: chunks, bytes: 100, path: "/store/model.gguf", loraAdapter: adapter });
    expect(loaded).toEqual({ backend: "cpu" });
    expect(calls.options).toEqual({ modelPath: "/store/model.gguf", loraAdapter: adapter });

    const generation = await engine.generate("the prompt", 7);
    expect(generation.text).toBe("the answer");
    // now() ticks 5ms per read: chat start → first chunk is one read later; 20 tokens over the rest.
    expect(generation.ttftMs).toBe(5);
    expect(generation.decodeTokensPerSec).toBe(4000);
  });

  it("hands the run's abort signal to the native chat call", async () => {
    let seen: AbortSignal | undefined;
    const bfi: BfiEngineLike = {
      backend: "cpu",
      load: vi.fn(async () => ({})),
      chat: vi.fn(async (_request: string, _onChunk: (chunk: string) => void, signal?: AbortSignal) => {
        seen = signal;
        return JSON.stringify({ choices: [{ message: { content: "x" } }] });
      }),
      unload: vi.fn(),
      dispose: vi.fn(),
    };
    const engine = createBfiEvalEngine(bfi);
    const controller = new AbortController();
    await engine.generate("the prompt", 7, controller.signal);
    expect(seen).toBe(controller.signal);
  });
});
