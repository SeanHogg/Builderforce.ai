/**
 * The `own_model.serve` span of a TENANT model on this host (own-model spec section 4a):
 * every download of a `tenant` row through the machine store records what bringing the
 * model onto this machine cost, on success and on failure.
 *
 * A decorator over the ONE file store (`createFileModelStore`): catalog rows pass straight
 * through; a `tenant` row is timed with the shared `startStage` contract, carrying the
 * artifact's journey trace id so the serve span joins the dataset, train, artifact and eval
 * spans of the same model. Attributes: `engine` (bfi / onnx-web), `host` (`vsix`), `loadMs`
 * (wall time to have the files in the store), `residentBytes` (the files' bytes) and
 * `cacheHit` (already in the shared store: nothing downloaded). `firstTokenMs` and
 * `decodeTokensPerSec` belong to the first decode, which this step does not run, so the
 * span lists them as missing rather than inventing them.
 *
 * `vscode`-free (the poster is injected), so it is unit tested in the harness.
 */
import { startStage, type OwnModelSpan } from "@builderforce/model-artifact";
import { TENANT_SPAN_WITHHELD, localEngineFor, randomTraceId, tenantModelOwner, tenantRowTraceId, type LocalCatalogModel } from "@seanhogg/builderforce-local-inference";
import type { FileModelStore, SpanWorkspace } from "@builderforce/agent-tools/node-bfi-host";

export interface TenantServeSpanDeps {
  /** The row a ref names (the static catalog plus the tenant rows). */
  rowOf(ref: string): LocalCatalogModel | undefined;
  /** Hands one finished span, and what {@link workspace} answered when its stage started, to the
   *  authenticated span ingest. Never awaited by the store. */
  post(span: OwnModelSpan, startedIn?: SpanWorkspace): void;
  /** The workspace in use now, asked as a stage starts: a person may switch before it ends. */
  workspace?: () => SpanWorkspace;
  /** Hears why a span was not recorded. */
  report?(line: string): void;
  /** Milliseconds; default `Date.now`. */
  clock?: () => number;
  /**
   * The host's memoized journey trace of an artifact (`tenantTraceId`), for a row rebuilt from a
   * manifest that carries none (an older artifact): the route, download and serve spans of one
   * artifact then share ONE trace. Undefined ⇒ {@link mintTrace}.
   */
  traceOf?: (artifactId: string) => string | undefined;
  /** A trace id for a row that carries none and that {@link traceOf} does not know; default a fresh random one. */
  mintTrace?: () => string;
}

/** The trace a tenant row's span rides: its own, else the host's memoized one, else a minted one. */
export function tenantSpanTraceId(row: LocalCatalogModel, deps: Pick<TenantServeSpanDeps, "traceOf" | "mintTrace">): string {
  return tenantRowTraceId(row, () => (row.source.kind === "tenant" ? deps.traceOf?.(row.source.artifactId) : undefined) ?? (deps.mintTrace ?? randomTraceId)());
}

/** The tenant rows' journey traces by artifact id — what the host hands its worker (`HostBfiWorkerData.tenantTraces`). */
export function tenantTracesOf(rows: readonly LocalCatalogModel[]): Record<string, string> {
  const traces: Record<string, string> = {};
  for (const row of rows) {
    if (row.source.kind === "tenant" && row.source.traceId) traces[row.source.artifactId] = row.source.traceId;
  }
  return traces;
}

/** The serve span's engine id (`EngineId`) for a local row. */
function engineOf(row: LocalCatalogModel): string {
  return localEngineFor(row) === "onnx" ? "onnx-web" : "bfi";
}

/** The part of a page engine the decode span wraps (structural: no brain-embedded type import). */
export interface ChatEngine {
  chatCompletions(body: { model?: unknown }, signal?: AbortSignal): Promise<AsyncIterable<unknown>>;
}

/** The tokens a chunk carries: its reported usage, else one per chunk that has content. */
function chunkContent(chunk: unknown): { hasContent: boolean; completionTokens?: number } {
  const c = chunk as { choices?: Array<{ delta?: { content?: unknown; tool_calls?: unknown } }>; usage?: { completion_tokens?: unknown } } | null;
  const delta = c?.choices?.[0]?.delta;
  const hasContent = (typeof delta?.content === "string" && delta.content.length > 0) || Array.isArray(delta?.tool_calls);
  const usage = c?.usage?.completion_tokens;
  return { hasContent, ...(typeof usage === "number" ? { completionTokens: usage } : {}) };
}

/**
 * The FIRST decode of each tenant model this engine serves, as an `own_model.serve` span
 * (the download span above has no decode to measure): `loadMs` is the time until the engine
 * starts streaming (the model is loaded first), `firstTokenMs` the time to the first content
 * chunk, `decodeTokensPerSec` the completion tokens (the engine's reported usage, else one per
 * content chunk) over the time from the first token to the last. Catalog rows pass through.
 * A failed first decode still finishes its span, with the error. "First" is per journey trace: when
 * a model's known trace changes (a workspace switch under a live worker), its next decode is
 * recorded on the new one. A decode that starts before the workspace is known does not count; the first
 * of each model is still posted, so the host reports it once, not on every decode.
 *
 * A model another workspace owns (the machine store holds every workspace's) still runs, but its
 * span is withheld: it would name that workspace's artifact and trace in the one in use.
 */
export function withTenantDecodeSpans<E extends ChatEngine>(engine: E, deps: TenantServeSpanDeps & { ref: (model: string) => string }): E {
  const clock = deps.clock ?? (() => Date.now());
  // The trace each model was last recorded on ("" = none known, so one was minted): one entry per
  // model, replaced when its trace changes, so switching sessions never grows it.
  const spanned = new Map<string, string>();
  // The workspace each model's span was last withheld from: logged once, not per decode.
  const withheldFrom = new Map<string, number>();
  // The models whose decode with no workspace known was handed over to be reported: once each.
  const reportedUnknown = new Set<string>();
  const chatCompletions = async (body: { model?: unknown }, signal?: AbortSignal): Promise<AsyncIterable<unknown>> => {
    const row = deps.rowOf(deps.ref(typeof body.model === "string" ? body.model : ""));
    if (row?.source.kind !== "tenant") return engine.chatCompletions(body, signal);
    const startedIn = deps.workspace?.();
    const current = startedIn?.tenantId;
    if (current !== undefined && tenantModelOwner(row, current) === "other") {
      if (withheldFrom.get(row.ref) !== current) deps.report?.(`[own-model] own_model.serve span not recorded: ${TENANT_SPAN_WITHHELD.other}`);
      withheldFrom.set(row.ref, current);
      return engine.chatCompletions(body, signal);
    }
    const known = tenantSpanTraceId(row, { traceOf: deps.traceOf, mintTrace: () => "" });
    if (spanned.get(row.ref) === known) return engine.chatCompletions(body, signal);
    if (startedIn && current === undefined) {
      if (reportedUnknown.has(row.ref)) return engine.chatCompletions(body, signal);
      reportedUnknown.add(row.ref);
    } else spanned.set(row.ref, known);
    const stage = startStage("serve", known || tenantSpanTraceId(row, deps), clock);
    const startedAt = clock();
    const base = { engine: engineOf(row), host: "vsix", residentBytes: row.bytes, cacheHit: false };
    let loadMs = 0;
    let firstAt: number | undefined;
    let chunks = 0;
    let usageTokens: number | undefined;
    const metrics = () => {
      const end = clock();
      const tokens = usageTokens ?? chunks;
      return {
        ...base,
        loadMs,
        ...(firstAt !== undefined ? { firstTokenMs: firstAt - startedAt } : {}),
        ...(firstAt !== undefined ? { decodeTokensPerSec: (tokens * 1000) / Math.max(1, end - firstAt) } : {}),
      };
    };
    let stream: AsyncIterable<unknown>;
    try {
      stream = await engine.chatCompletions(body, signal);
    } catch (error) {
      loadMs = clock() - startedAt;
      deps.post(stage.finish(metrics(), error, { model: row.model }), startedIn);
      throw error;
    }
    loadMs = clock() - startedAt;
    const post = deps.post;
    return (async function* timed() {
      let failure: unknown;
      try {
        for await (const chunk of stream) {
          const seen = chunkContent(chunk);
          if (seen.hasContent) {
            firstAt ??= clock();
            chunks++;
          }
          if (seen.completionTokens !== undefined) usageTokens = seen.completionTokens;
          yield chunk;
        }
      } catch (error) {
        failure = error;
        throw error;
      } finally {
        post(stage.finish(metrics(), failure, { model: row.model, ...(usageTokens !== undefined || chunks > 0 ? { outputTokens: usageTokens ?? chunks } : {}) }), startedIn);
      }
    })();
  };
  return { ...engine, chatCompletions } as E;
}

export function withTenantServeSpans(store: FileModelStore, deps: TenantServeSpanDeps): FileModelStore {
  const clock = deps.clock ?? (() => Date.now());
  return {
    ...store,
    async download(ref, onProgress, signal) {
      const row = deps.rowOf(ref);
      if (row?.source.kind !== "tenant") return store.download(ref, onProgress, signal);
      const stage = startStage("serve", tenantSpanTraceId(row, deps), clock);
      const startedIn = deps.workspace?.();
      const startedAt = clock();
      let cacheHit = false;
      const metrics = () => ({
        engine: engineOf(row),
        host: "vsix",
        loadMs: Math.max(0, clock() - startedAt),
        residentBytes: row.bytes,
        cacheHit,
      });
      try {
        cacheHit = (await store.status(ref)) === "ready";
        if (!cacheHit) await store.download(ref, onProgress, signal);
      } catch (error) {
        deps.post(stage.finish(metrics(), error, { model: row.model }), startedIn);
        throw error;
      }
      deps.post(stage.finish(metrics(), undefined, { model: row.model }), startedIn);
    },
  };
}
