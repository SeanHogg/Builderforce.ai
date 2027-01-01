/**
 * The editor's P1 created-model evaluation loop (docs/specs/own-model.md §4, Eval): the host side
 * of the Model Studio's `localEvaluator` port for the formats only a local engine runs — GGUF and
 * base+LoRA artifacts.
 *
 * Every artifact file comes through the machine's ONE tenant store (`FileModelStore`): already
 * cached, or downloaded and verified against the artifact's §2 manifest on the way in — an
 * unverifiable artifact is never scored. Each arm runs on the native `BfiEngine`, an adapter
 * merged over its base through `load`'s `loraAdapter` option, and base and adapted model answer
 * the SAME held-out prompts; where the job's data supports them (a resolvable base, training rows
 * to retrieve from) the retrieval control and the combined arm answer them too.
 *
 * Counting is honest: a pass is an exact match, a lost pass is a row the base passed and the
 * candidate did not, a row the engine failed on is a failure (never silently scored), and there is
 * no neutral fallback number. The run is recorded as ONE immutable `EvaluationRecord`
 * (`@builderforce/model-artifact`), validated before it is handed back; the Studio posts its
 * candidate-arm summary to the client-eval route.
 *
 * Free of `vscode` — the store, the rows, the manifests and the engine factory are injected, so
 * the loop is unit tested with fakes; `runtime.ts` and `worker.ts` are untouched.
 */
import { createHash } from "node:crypto";
import {
  EVALUATION_RECORD_VERSION,
  artifactDigest,
  beatsBothControls,
  datasetRowContentKey,
  evaluationRecordProblems,
  exactMatch,
  meanOf,
  percentile,
  rougeL,
  round4,
  splitOf,
  evalTokens,
  type ArtifactManifest,
  type DatasetRow,
  type EvaluationArmId,
  type EvaluationArmMetrics,
  type EvaluationDecision,
  type EvaluationRecord,
} from "@builderforce/model-artifact";
// The narrow subpaths, never the package barrel: the extension host's tsc has no JSX and no React,
// and the barrel re-exports the Studio's TSX (`contracts/modelStudioPeers.test.ts`).
import type { ClientEvalPost } from "@builderforce/model-studio/client";
import type {
  StudioLocalEvalOutcome,
  StudioLocalEvalRefusal,
  StudioLocalEvalRequest,
  StudioLocalEvaluator,
} from "@builderforce/model-studio/host/engines";
import type { LocalCatalogModel } from "@seanhogg/builderforce-local-inference";
import { messageOf } from "../shared/messageOf";

/** The evaluator's own version, recorded on every record it writes. */
export const LOCAL_EVALUATOR_VERSION = "1";

/** The prompt templates the arms render with (recorded as the record's `template`). */
export const LOCAL_EVAL_TEMPLATE = "instruction-chat-v1";

/** A generation is bounded, so a held-out row cannot decode forever. */
export const LOCAL_EVAL_MAX_TOKENS = 256;

/** Held-out rows scored at most, the server's own eval cap (api `MAX_EVAL_ROWS`). */
export const LOCAL_EVAL_MAX_ROWS = 50;

/** The retrieval control's examples per prompt: the nearest training rows. */
export const LOCAL_EVAL_RETRIEVAL_EXAMPLES = 2;

/** A model opened from the store, as the engine loads it (an adapter row's open carries `loraAdapter`). */
export interface EvalModelSource {
  stream: ReadableStream<Uint8Array>;
  bytes: number;
  path?: string;
  loraAdapter?: { chunks: ReadableStream<Uint8Array>; totalBytes: number; config: Record<string, unknown>; architecture?: string };
}

/** One deterministic answer, measured: the text, time to first token and the decode rate. */
export interface EvalGeneration {
  text: string;
  ttftMs: number;
  decodeTokensPerSec: number;
}

/** The narrow engine the loop drives; the native adapter is {@link createBfiEvalEngine}, tests inject fakes. */
export interface LocalEvalEngine {
  /** Load the opened model; resolves the backend it loaded on. Rejects when it cannot. */
  load(model: EvalModelSource): Promise<{ backend: string }>;
  generate(prompt: string, maxTokens: number): Promise<EvalGeneration>;
  unload(): void;
  dispose(): void;
}

/** The slice of the tenant file store the loop reads (the runtime's `store` satisfies it). */
export interface LocalEvalStore {
  status(ref: string): Promise<"absent" | "ready">;
  download(ref: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
  open(ref: string): Promise<EvalModelSource>;
}

export interface LocalModelEvaluatorDeps {
  store: LocalEvalStore;
  /** The tenant's catalog rows, read per call: an adapter row names its base (`source.baseRef`). */
  rows(): readonly LocalCatalogModel[];
  /** An artifact's §2 manifest, from the same listing the rows came from. */
  manifestOf(artifactId: string): ArtifactManifest | undefined;
  /** The native engine, one per evaluation; `null` when this build or machine has none. */
  engine(): Promise<LocalEvalEngine | null>;
  /** The engine build's version (the native addon's SOURCE revision), recorded on the record. */
  engineVersion(): string;
  /** Device facts for the record's hardware block; absent ⇒ the loaded backend only. */
  hardware?(): Promise<{ deviceMemoryBytes?: number; gpu?: string }>;
  /** Milliseconds; default `Date.now`. */
  now?(): number;
  /** Where a skipped control arm is reported (default `console.error`). */
  report?: (line: string) => void;
}

/** The native `BfiEngine`'s own shape, structurally (`@seanhogg/bfi-node` satisfies it). */
export interface BfiEngineLike {
  readonly backend: string;
  load(
    chunks: ReadableStream<Uint8Array>,
    totalBytes: number,
    onProgress?: (loaded: number, total: number) => void,
    options?: { modelPath?: string; loraAdapter?: EvalModelSource["loraAdapter"] },
  ): Promise<{ backend?: string }>;
  chat(requestJson: string, onChunk: (chunkJson: string) => void, signal?: AbortSignal): Promise<string>;
  unload(): void;
  dispose(): void;
}

const nodeSha256 = async (bytes: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(createHash("sha256").update(bytes).digest());

const sha256Text = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/**
 * The real engine behind the loop: the native addon's `BfiEngine`, driven over one model at a
 * time. A load hands the store's opened bytes through with the options the store resolved
 * (`modelPath` so the weights are read from the file, `loraAdapter` for an adapter row); an
 * answer is one greedy chat turn, its TTFT the wait for the first streamed chunk and its decode
 * rate the completion tokens over the time after it.
 */
export function createBfiEvalEngine(engine: BfiEngineLike, now: () => number = () => Date.now()): LocalEvalEngine {
  return {
    async load(model) {
      const info = await engine.load(model.stream, model.bytes, undefined, {
        ...(model.path ? { modelPath: model.path } : {}),
        ...(model.loraAdapter ? { loraAdapter: model.loraAdapter } : {}),
      });
      return { backend: info.backend ?? engine.backend };
    },
    async generate(prompt, maxTokens) {
      let firstChunkMs: number | undefined;
      const started = now();
      const finalJson = await engine.chat(
        JSON.stringify({ model: "local-eval", messages: [{ role: "user", content: prompt }], temperature: 0, max_tokens: maxTokens, stream: true }),
        () => {
          firstChunkMs ??= now();
        },
      );
      const ended = now();
      const parsed = JSON.parse(finalJson) as { choices?: Array<{ message?: { content?: unknown } }>; usage?: { completion_tokens?: unknown } };
      const content = parsed.choices?.[0]?.message?.content;
      const completionTokens = typeof parsed.usage?.completion_tokens === "number" ? parsed.usage.completion_tokens : 0;
      const decodeSeconds = Math.max(0, (ended - (firstChunkMs ?? ended)) / 1000);
      return {
        text: typeof content === "string" ? content : "",
        ttftMs: Math.max(0, (firstChunkMs ?? ended) - started),
        decodeTokensPerSec: decodeSeconds > 0 ? completionTokens / decodeSeconds : 0,
      };
    },
    unload: () => engine.unload(),
    dispose: () => engine.dispose(),
  };
}

/** A row as the model reads it: the instruction, with its input folded beneath. */
export function evalPromptText(row: DatasetRow): string {
  return row.input ? `${row.instruction}\n\n${row.input}` : row.instruction;
}

/**
 * The retrieval control's context: the `k` training rows nearest the held-out prompt by token
 * overlap (ties in file order, so the choice is deterministic), most relevant first.
 */
export function retrievalExamples(row: DatasetRow, trainRows: readonly DatasetRow[], k: number = LOCAL_EVAL_RETRIEVAL_EXAMPLES): DatasetRow[] {
  const wanted = new Set(evalTokens(evalPromptText(row)));
  return trainRows
    .map((train, index) => ({ train, index, score: evalTokens(evalPromptText(train)).filter((token) => wanted.has(token)).length }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, k)
    .map((entry) => entry.train);
}

/** The prompt one arm answers: the row's text, with retrieved examples prefixed for a retrieval arm. */
export function renderEvalPrompt(row: DatasetRow, examples?: readonly DatasetRow[]): string {
  if (!examples || examples.length === 0) return evalPromptText(row);
  const context = examples.map((example) => `Q: ${evalPromptText(example)}\nA: ${example.output}`).join("\n\n");
  return `${context}\n\nQ: ${evalPromptText(row)}\nA:`;
}

interface RowOutcome {
  row: DatasetRow;
  output?: string;
  exact?: number;
  rougeL?: number;
  ttftMs?: number;
  decodeTokensPerSec?: number;
}

interface ArmRun {
  metrics: EvaluationArmMetrics;
  backend: string;
  outcomes: RowOutcome[];
}

const refuse = (code: StudioLocalEvalRefusal, detail?: string): StudioLocalEvalOutcome => ({ ok: false, code, ...(detail ? { detail } : {}) });

/** The row of `rows` whose source is `artifactId`, when the listing projected one. */
function rowForArtifact(rows: readonly LocalCatalogModel[], artifactId: string): LocalCatalogModel | undefined {
  return rows.find((row) => row.source.kind === "tenant" && row.source.artifactId === artifactId);
}

/** The base ref of an adapter row, when the row is one. */
function adapterBaseRef(row: LocalCatalogModel): string | undefined {
  return row.source.kind === "tenant" ? row.source.baseRef : undefined;
}

/** One arm's run: load, answer every held-out row, unload — failures counted, never thrown past the arm. */
async function runArm(
  engine: LocalEvalEngine,
  source: EvalModelSource,
  evalRows: readonly DatasetRow[],
  trainRows: readonly DatasetRow[],
  retrieval: boolean,
  now: () => number,
): Promise<ArmRun> {
  const loadStarted = now();
  const loaded = await engine.load(source);
  const loadMs = Math.max(0, now() - loadStarted);
  const outcomes: RowOutcome[] = [];
  try {
    for (const row of evalRows) {
      const prompt = retrieval ? renderEvalPrompt(row, retrievalExamples(row, trainRows)) : renderEvalPrompt(row);
      try {
        const generation = await engine.generate(prompt, LOCAL_EVAL_MAX_TOKENS);
        outcomes.push({
          row,
          output: generation.text,
          exact: exactMatch(generation.text, row.output),
          rougeL: round4(rougeL(generation.text, row.output)),
          ttftMs: generation.ttftMs,
          decodeTokensPerSec: generation.decodeTokensPerSec,
        });
      } catch {
        // A row the engine failed on is a failure: it lands in `counts.failures`, never in the metrics.
        outcomes.push({ row });
      }
    }
  } finally {
    engine.unload();
  }
  const answered = outcomes.filter((outcome) => outcome.output !== undefined);
  const memoryBytes = source.bytes + (source.loraAdapter?.totalBytes ?? 0);
  return {
    backend: loaded.backend,
    outcomes,
    metrics: {
      rows: answered.length,
      ...(answered.length > 0
        ? { exact: round4(meanOf(answered.map((o) => o.exact!))), rougeL: round4(meanOf(answered.map((o) => o.rougeL!))) }
        : {}),
      passes: answered.filter((o) => o.exact === 1).length,
      ttftMsP50: round4(percentile(answered.map((o) => o.ttftMs!), 50)),
      ttftMsP95: round4(percentile(answered.map((o) => o.ttftMs!), 95)),
      decodeTokensPerSec: round4(meanOf(answered.map((o) => o.decodeTokensPerSec!))),
      memoryBytes,
      loadMs: round4(loadMs),
    },
  };
}

/** The decision the paired comparison supports: the candidate must beat the base AND the retrieval control. */
export function evaluationDecision(arms: Partial<Record<EvaluationArmId, EvaluationArmMetrics>>): EvaluationDecision {
  const candidate = arms.candidate?.rougeL;
  const base = arms.base?.rougeL;
  if (candidate === undefined || base === undefined) return "no-control";
  return beatsBothControls(candidate, base, arms.retrieval?.rougeL ?? base) ? "beats-controls" : "does-not-beat-controls";
}

export function createLocalModelEvaluator(deps: LocalModelEvaluatorDeps): StudioLocalEvaluator {
  const now = deps.now ?? (() => Date.now());
  const report = deps.report ?? ((line: string) => console.error(line));

  const evaluate = async (request: StudioLocalEvalRequest): Promise<StudioLocalEvalOutcome> => {
    // The held-out rows must be the predetermined split's and free of training content — a row
    // that splits to train, or whose content also sits in the training rows, ends the run.
    const trainContent = new Set(request.trainRows.map(datasetRowContentKey));
    for (const row of request.evalRows) {
      if (splitOf(row, request.seed, request.evalRatio) !== "eval") {
        return refuse("eval_overlap", "a held-out row splits to train under the dataset's seed");
      }
      if (trainContent.has(datasetRowContentKey(row))) {
        return refuse("eval_overlap", "a held-out row's content also appears in the training rows");
      }
    }
    const evalRows = request.evalRows.slice(0, LOCAL_EVAL_MAX_ROWS);

    // The artifact, and the proof the bytes scored are the bytes the server listed.
    const manifest = deps.manifestOf(request.artifactId);
    const artifactRow = rowForArtifact(deps.rows(), request.artifactId);
    if (!manifest || !artifactRow) return refuse("artifact_unknown", `no local row or manifest for ${request.artifactId}`);
    const digest = await artifactDigest(manifest, nodeSha256);
    if (request.artifactDigest && digest !== request.artifactDigest) {
      return refuse("digest_mismatch", "the listed artifact and the server's digest differ");
    }

    // The comparison's base: an adapter's own base ref, else the job's base artifact.
    const baseRef = adapterBaseRef(artifactRow) ?? (request.baseArtifactId ? rowForArtifact(deps.rows(), request.baseArtifactId)?.ref : undefined);

    // Everything the run reads is in the store first (downloaded and verified on the way in).
    const refs = [artifactRow.ref, ...(baseRef && baseRef !== artifactRow.ref ? [baseRef] : [])];
    for (const ref of refs) {
      try {
        if ((await deps.store.status(ref)) !== "ready") await deps.store.download(ref);
      } catch (error) {
        return refuse("download_failed", messageOf(error));
      }
    }

    const engine = await deps.engine();
    if (!engine) return refuse("engine_unavailable", "this machine has no native bfi engine");

    // Base, candidate, then the retrieval controls over the same prompts; a control that cannot
    // load is reported and skipped — the candidate's account stands on its own.
    const isAdapter = adapterBaseRef(artifactRow) !== undefined;
    const plan: Array<{ id: EvaluationArmId; ref: string; retrieval: boolean }> = [
      ...(baseRef ? [{ id: "base" as const, ref: baseRef, retrieval: false }] : []),
      { id: "candidate", ref: artifactRow.ref, retrieval: false },
      ...(baseRef && request.trainRows.length > 0 ? [{ id: "retrieval" as const, ref: baseRef, retrieval: true }] : []),
      ...(baseRef && baseRef !== artifactRow.ref && isAdapter && request.trainRows.length > 0
        ? [{ id: "combined" as const, ref: artifactRow.ref, retrieval: true }]
        : []),
    ];
    const arms: Partial<Record<EvaluationArmId, ArmRun>> = {};
    try {
      for (const arm of plan) {
        let source: EvalModelSource;
        try {
          source = await deps.store.open(arm.ref);
        } catch (error) {
          if (arm.id === "candidate") return refuse("load_failed", messageOf(error));
          report(`[eval] control arm ${arm.id} skipped: ${messageOf(error)}`);
          continue;
        }
        try {
          arms[arm.id] = await runArm(engine, source, evalRows, request.trainRows, arm.retrieval, now);
        } catch (error) {
          if (arm.id === "candidate") return refuse("load_failed", messageOf(error));
          report(`[eval] control arm ${arm.id} skipped: ${messageOf(error)}`);
        }
      }
    } finally {
      engine.dispose();
    }
    const candidate = arms.candidate!;
    const base = arms.base;

    // Honest counts: the candidate's passes, the passes it lost against the base, and its failures.
    const basePassed = new Set(
      (base?.outcomes ?? []).filter((outcome) => outcome.exact === 1).map((outcome) => datasetRowContentKey(outcome.row)),
    );
    const lostPasses = candidate.outcomes.filter(
      (outcome) => outcome.exact !== undefined && outcome.exact !== 1 && basePassed.has(datasetRowContentKey(outcome.row)),
    ).length;
    const failures = candidate.outcomes.filter((outcome) => outcome.output === undefined).length;

    const armMetrics = (id: EvaluationArmId): EvaluationArmMetrics | undefined => arms[id]?.metrics;
    const hardware = (await deps.hardware?.().catch(() => undefined)) ?? {};
    const baseManifest = request.baseArtifactId ? deps.manifestOf(request.baseArtifactId) : undefined;
    const record: EvaluationRecord = {
      version: EVALUATION_RECORD_VERSION,
      artifactId: request.artifactId,
      artifactDigest: digest,
      ...(request.baseArtifactId ? { baseArtifactId: request.baseArtifactId } : {}),
      ...(baseManifest ? { baseDigest: await artifactDigest(baseManifest, nodeSha256) } : {}),
      ...(isAdapter ? { adapterArtifactId: request.artifactId, adapterDigest: digest } : {}),
      template: LOCAL_EVAL_TEMPLATE,
      dataset: {
        id: request.datasetId,
        digest: request.datasetDigest,
        split: "eval",
        seed: request.seed,
        evalRatio: request.evalRatio,
        rows: evalRows.length,
      },
      // The engine the server named for this artifact (`needs-client-eval`'s `engine`); an id the
      // record's validator does not know ends the run as `record_invalid`, never a mislabeled record.
      engine: request.engine as EvaluationRecord["engine"],
      backend: candidate.backend,
      engineVersion: deps.engineVersion(),
      evaluatorVersion: LOCAL_EVALUATOR_VERSION,
      hardware: { backend: candidate.backend, ...hardware },
      arms: {
        ...(armMetrics("base") ? { base: armMetrics("base")! } : {}),
        candidate: candidate.metrics,
        ...(armMetrics("retrieval") ? { retrieval: armMetrics("retrieval")! } : {}),
        ...(armMetrics("combined") ? { combined: armMetrics("combined")! } : {}),
      },
      counts: { functionalPasses: candidate.metrics.passes, lostPasses, failures },
      decision: evaluationDecision({
        ...(armMetrics("base") ? { base: armMetrics("base")! } : {}),
        candidate: candidate.metrics,
        ...(armMetrics("retrieval") ? { retrieval: armMetrics("retrieval")! } : {}),
      }),
      createdAt: new Date(now()).toISOString(),
    };
    const problems = evaluationRecordProblems(record);
    if (problems.length > 0) return refuse("record_invalid", problems.join("; "));

    // The transcript the summary's digest names: every held-out row, its expected and actual output.
    const transcript = candidate.outcomes.map((outcome) => ({
      instruction: outcome.row.instruction,
      input: outcome.row.input ?? "",
      expected: outcome.row.output,
      ...(outcome.output !== undefined ? { output: outcome.output, exact: outcome.exact, rougeL: outcome.rougeL } : { failed: true }),
    }));
    const answered = candidate.outcomes.filter((outcome) => outcome.output !== undefined);
    const scored = answered.length > 0;
    const post: ClientEvalPost = {
      datasetId: request.datasetId,
      summary: {
        rows: answered.length,
        metrics: scored ? { exact: candidate.metrics.exact, rougeL: candidate.metrics.rougeL } : {},
        scored,
        engine: request.engine,
        artifactDigest: digest,
      },
      transcriptDigest: sha256Text(JSON.stringify(transcript)),
      ...(scored ? { rowScores: answered.map((outcome) => outcome.rougeL!) } : {}),
      record,
      timing: {
        loadMs: candidate.metrics.loadMs,
        latencyP50Ms: candidate.metrics.ttftMsP50,
        latencyP95Ms: candidate.metrics.ttftMsP95,
        tokensPerSec: candidate.metrics.decodeTokensPerSec,
      },
    };
    return { ok: true, record, post };
  };

  return { evaluate };
}
