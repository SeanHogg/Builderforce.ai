import { describe, expect, it, vi } from "vitest";
import * as os from "node:os";
import { splitOf, type ArtifactManifest, type DatasetRow } from "@builderforce/model-artifact";
import type { StudioLocalEvalRequest } from "@builderforce/model-studio/host/engines";
import { tenantCatalogRows, type TenantArtifactListing } from "@seanhogg/builderforce-local-inference";
import nativeSource from "../../../../packages/bfi-node/SOURCE.json";
import { createHostLocalEvaluator, type NativeBfiModule } from "./localEvaluatorHost";
import type { BfiEngineLike, EvalModelSource } from "./localEvaluator";

/**
 * The host's evaluator CONSTRUCTION: the addon resolved like the runtime's and mapped once for any
 * number of evaluations, an engine created per run, the machine's facts on the record, and the
 * `engine_unavailable` refusal where this build or machine has no addon. The loop itself is covered
 * by `localEvaluator.test.ts`.
 */

const FT: TenantArtifactListing = { id: "ft1", format: "gguf", architecture: "qwen3", files: [{ path: "model.gguf", bytes: 1100 }] };
const ROWS = tenantCatalogRows([FT]);
const MANIFEST: ArtifactManifest = {
  id: FT.id,
  tenantId: 7,
  format: "gguf",
  architecture: "qwen3",
  files: [{ path: "model.gguf", bytes: 1100, sha256: "ab".repeat(32) }],
  license: "apache-2.0",
  provenance: {},
};

const SEED = "eval-seed";
const ALL: DatasetRow[] = Array.from({ length: 24 }, (_, i) => ({ instruction: `question ${i}`, output: `answer ${i}` }));
const EVAL_ROWS = ALL.filter((row) => splitOf(row, SEED, 0.5) === "eval").slice(0, 2);

function requestFor(): StudioLocalEvalRequest {
  return {
    jobId: "job-1",
    artifactId: "ft1",
    baseArtifactId: null,
    datasetId: "ds-1",
    datasetDigest: "d".repeat(64),
    seed: SEED,
    evalRatio: 0.5,
    evalRows: EVAL_ROWS,
    trainRows: [],
    engine: "bfi",
    artifactDigest: "",
    traceId: "t".repeat(32),
  };
}

const store = {
  status: vi.fn(async () => "ready" as const),
  download: vi.fn(async () => undefined),
  open: vi.fn(async (): Promise<EvalModelSource> => ({
    stream: new ReadableStream<Uint8Array>({ start: (controller) => controller.close() }),
    bytes: 1100,
    path: "/store/ft1",
  })),
};

/** A `BfiEngine` stand-in: answers every prompt with the held-out row's expected output. */
function fakeBfiEngine(answer: string): BfiEngineLike {
  return {
    backend: "cpu",
    load: vi.fn(async () => ({ backend: "cpu" })),
    chat: vi.fn(async (_request: string, onChunk: (chunk: string) => void) => {
      onChunk("{}");
      return JSON.stringify({ choices: [{ message: { content: answer } }], usage: { completion_tokens: 3 } });
    }),
    unload: vi.fn(),
    dispose: vi.fn(),
  };
}

function deps(loadNative: (addonPath: string | undefined, onFailure?: (error: unknown) => void) => NativeBfiModule | null) {
  return {
    extensionPath: "/ext",
    store,
    rows: () => ROWS,
    manifestOf: (artifactId: string) => (artifactId === FT.id ? MANIFEST : undefined),
    nativePath: "/ext/out/bfi_node.win32-x64.node",
    loadNative,
    report: vi.fn(),
  };
}

describe("createHostLocalEvaluator", () => {
  it("maps the addon once and creates an engine per evaluation", async () => {
    const create = vi.fn(async () => fakeBfiEngine(EVAL_ROWS[0]!.output));
    const loadNative = vi.fn(() => ({ BfiEngine: { create } }));
    const evaluator = createHostLocalEvaluator(deps(loadNative));

    const first = await evaluator.evaluate(requestFor());
    const second = await evaluator.evaluate(requestFor());
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(loadNative).toHaveBeenCalledTimes(1);
    expect(loadNative).toHaveBeenCalledWith("/ext/out/bfi_node.win32-x64.node", expect.any(Function));
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("records the vendored addon's version and the machine's memory", async () => {
    const evaluator = createHostLocalEvaluator(deps(() => ({ BfiEngine: { create: async () => fakeBfiEngine(EVAL_ROWS[0]!.output) } })));
    const outcome = await evaluator.evaluate(requestFor());
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.record.engineVersion).toBe(nativeSource.version);
    expect(outcome.record.hardware.deviceMemoryBytes).toBe(os.totalmem());
  });

  it("refuses with engine_unavailable where the build ships no addon, without asking the loader twice", async () => {
    const loadNative = vi.fn(() => null);
    const evaluator = createHostLocalEvaluator({ ...deps(loadNative), nativePath: null });
    const outcome = await evaluator.evaluate(requestFor());
    expect(outcome).toMatchObject({ ok: false, code: "engine_unavailable" });
    expect(loadNative).toHaveBeenCalledTimes(1);
    expect(loadNative).toHaveBeenCalledWith(undefined, expect.any(Function));
    await evaluator.evaluate(requestFor());
    expect(loadNative).toHaveBeenCalledTimes(1);
  });

  it("reports an addon that will not load, then refuses the same way", async () => {
    const loadNative = (_addon: string | undefined, onFailure?: (error: unknown) => void) => {
      onFailure?.(new Error("missing dll"));
      return null;
    };
    const hostDeps = deps(loadNative);
    const evaluator = createHostLocalEvaluator(hostDeps);
    const outcome = await evaluator.evaluate(requestFor());
    expect(outcome).toMatchObject({ ok: false, code: "engine_unavailable" });
    expect(hostDeps.report).toHaveBeenCalledWith(expect.stringContaining("missing dll"));
  });
});
