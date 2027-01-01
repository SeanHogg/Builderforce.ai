/**
 * `bfi` WITHOUT the chat panel — the registry's `fallbackReach: 'host'` (PRD 34 §3.1) —
 * and the editor's ONE CPU engine.
 *
 * The extension host runs the same `bfi-web` wasm itself, CPU backend, in a
 * `worker_threads` worker (`worker.ts`), and offers it to the page-engine bridge as a
 * port that serves only the host-fallback runtimes. The bridge asks a webview first,
 * which offers a Bonsai row only when it runs on WebGPU; every CPU turn — panel open or
 * closed — lands here, so the chat UI's thread never decodes on the CPU and one CPU copy
 * of a model is resident. `resolveModelRoute` and the local-first probe read
 * `hostPageEngines.connected(runtime)` and need no branch for it.
 *
 * The worker's life is brain-embedded's ONE engine-worker lifecycle
 * (`createEngineWorker`): started on the first request, respawned after a crash or a wasm
 * trap, torn down after five idle minutes. The port is attached only while the host's
 * file cache holds a model for one of these runtimes; that cache is the editor's ONE copy
 * (`files`, the model-file frames the webview's store uses), so a download re-attaches.
 *
 * The webview's picker needs this engine's record too — a model that fits only the
 * CPU is downloaded from there and served here — so `files` answers `modelFile.support`
 * without starting the worker: from the native engine's own probe when this build ships
 * the addon (its GPU, its RAM — cheap, no wasm), else from what the host can read
 * without the wasm (`bfiSupportWithoutWasm` over `os.totalmem()`).
 *
 * With the native engine (`@builderforce/agent-tools/node-bfi-host`) the worker serves the GPU too, and its port
 * is PREFERRED on the bridge: it owns a Bonsai row even while a webview could serve it.
 */
import * as os from "node:os";
import * as path from "node:path";
import { Worker } from "node:worker_threads";
import {
  createEmbeddingHost,
  createExpertSizeReader,
  createFileModelStore,
  createHubLfsLookup,
  loadNativeBfi,
  migrateModelStore,
  seedModelStore,
  type SeededModels,
  nativeAddonPath,
  type FileFetch,
  type FileModelStore,
  type SpanWorkspace,
  type TenantCatalogSnapshot,
} from "@builderforce/agent-tools/node-bfi-host";
import type { ArtifactManifest, OwnModelSpan } from "@builderforce/model-artifact";
import { addonFileName, loadBfiNode } from "@seanhogg/bfi-node";
import {
  HOST_FALLBACK_RUNTIMES,
  defaultModelStoreDir,
  localCatalogFor,
  localCatalogModel,
  type LocalCatalogModel,
  type LocalDeviceSupport,
} from "@seanhogg/builderforce-local-inference";
import { BFI_PREWARM_REF, bfiPrewarmRequest, createEngineWorker, type EngineWorkerHandle } from "@seanhogg/builderforce-brain-embedded";
import { bfiSupportWithoutWasm, createBfiEmbedder, withExpertPaging, withGpuRefused, type BfiEmbedder, type BfiModule } from "@seanhogg/builderforce-brain-embedded/bfi";
import type { HostPageEngineBridge, PageEnginePort } from "../panels/pageEngineBridge";
import { createModelFileServer, type ModelFileServer } from "./modelFileServer";
import { createFitReportReader, withFitReports } from "./fitReports";
import { nativeFailureLine } from "./nativeFailure";
import { HOST_BFI_PREWARM_ID, isHostBfiActivity, type HostBfiActivity, HOST_BFI_TRACES_FRAME, isHostBfiGpuRefusedFrame, isHostBfiReportFrame, isHostBfiSpanFrame, type HostBfiTracesFrame, type HostBfiWorkerData } from "./protocol";
import { tenantTracesOf, withTenantServeSpans } from "./tenantServeSpans";

export interface HostBfiRuntimeOptions {
  /** The extension's install directory (`context.extensionPath`). */
  extensionPath: string;
  /** `context.globalStorageUri.fsPath`. */
  storagePath: string;
  bridge: HostPageEngineBridge;
  /** Injected by tests. */
  store?: FileModelStore;
  /** The native addon's path (`null` = none); default: detected in `out/`. */
  nativePath?: string | null;
  /** Loads the addon (default: `@seanhogg/bfi-node`'s own loader); injected by tests. */
  loadNative?: (addonPath: string | undefined, onFailure?: (error: unknown) => void) => BfiModule | null;
  spawn?: (script: string, data: HostBfiWorkerData) => Pick<Worker, "postMessage" | "on" | "terminate">;
  /** Idle teardown (default the lifecycle's five minutes). */
  idleMs?: number;
  /** The machine model store; default `defaultModelStoreDir(process.env, os.homedir())`. */
  modelStoreDir?: string;
  /** The models this app's installer ships, copied into the store before the first cache read (`seedModelStore`). */
  bundledModels?: { dir: string; seeded: SeededModels };
  /** Moves the old private folder into the store once (default `migrateModelStore`); injected by tests. */
  migrate?: (from: string, to: string) => Promise<unknown>;
  /** The tenant's own rows (`tenantCatalogRows`), read per call; none by default. */
  tenantRows?: () => readonly LocalCatalogModel[];
  /** The authenticated API client a tenant row's files download through. */
  tenantFetch?: FileFetch;
  /** A tenant artifact's §2 manifest (`TenantModelRows.manifestOf`): its files are verified against it. */
  tenantManifest?: (artifactId: string) => ArtifactManifest | undefined;
  /** Receives each `own_model.serve` / `own_model.download` span of a tenant download (`ownModelSpanPoster.ts`). */
  postSpan?: (span: OwnModelSpan, startedIn?: SpanWorkspace) => void;
  /** The workspace in use now: each span is posted with the one its stage started in; none by default. */
  workspace?: () => SpanWorkspace;
  /** Where a failure that is not a thrown error is reported (default `console.error`). */
  report?: (line: string) => void;
  onActivity?: (frame: HostBfiActivity | undefined) => void;
  /** The memory for a mixture-of-experts model's experts (`HostBfiWorkerData.expertMemory`), read when a worker starts. */
  expertMemory?: () => string;
  /**
   * The native addon is here but did not load, so the host runs the slower wasm: called once
   * per runtime (default: a line to `report`). Never called where the build ships no addon.
   */
  onNativeFailure?: (error: unknown) => void;
}

/** Where this extension kept its models before the shared store (OWN-G006): migrated once. */
export function legacyModelDir(storagePath: string): string {
  return path.join(storagePath, "local-models", "bfi");
}

export interface HostBfiRuntime {
  /** Best effort. Resolves on dispatch or skip, without waiting for the model load. */
  prewarm?(pinned?: boolean): Promise<void>;
  /** Re-read the cache and attach / detach the port to match. Serialized: a call while
   *  one runs queues exactly one follow-up. */
  refresh(): Promise<void>;
  /** Hand the running worker the workspace and the rows' traces as they are NOW (no traces after a session reset),
   *  without the cache read of {@link refresh}: the port stays attached and a running answer goes on. */
  pushTenantTraces(): void;
  /** The cache as the webview's model store sees it (the panel answers its frames). */
  readonly files: ModelFileServer;
  /** The cache itself — where a provisioned model lands (`provision.ts`). */
  readonly store: FileModelStore;
  /** The models already on this machine, and those the installer ships, are in the store. Never rejects. */
  readonly settled: Promise<void>;
  /** The engine runs natively (`@seanhogg/bfi-node`) rather than as wasm. Reading it
   *  loads the addon (once). */
  readonly native: boolean;
  /** This engine's device record, without starting the worker. `snapshot`: a listing being read, whose rows and files
   *  the record is about instead of the published ones. */
  support(snapshot?: TenantCatalogSnapshot): Promise<LocalDeviceSupport>;
  /**
   * The native search embedder defaults to Qwen3-Embedding 0.6B Q8_0 on its own CPU engine.
   * Returns null without the addon. Running WebAssembly here would block the extension host.
   */
  embedder(): BfiEmbedder | null;
  /** The embedding model's cached file as `<path>@<save time>`, or undefined when it is not cached. */
  embeddingModelStamp(): string | undefined;
  /** The embedding recipe revision the addon states; undefined where the host has no addon. */
  embeddingRevision(): Promise<string | undefined>;
  dispose(): void;
}

/** The bundle entries esbuild writes beside `out/extension.js`. */
export const HOST_BFI_WORKER_FILE = "bfiHostWorker.js";
export const HOST_BFI_WASM_FILE = "bfi_web_bg.wasm";

/** A cold host worker compiles the wasm and reads the cache before its first answer, so
 *  its probes wait longer than a webview's. */
export const HOST_BFI_PROBE_TIMEOUT_MS = 10_000;

const RUNTIMES = HOST_FALLBACK_RUNTIMES.map((r) => r.id);
const ROWS = RUNTIMES.flatMap((runtime) => localCatalogFor(runtime).filter((m) => m.source.kind === "hf-file"));

export function installHostBfiRuntime(options: HostBfiRuntimeOptions): HostBfiRuntime {
  const out = path.join(options.extensionPath, "out");
  const addon = options.nativePath === undefined ? nativeAddonPath(out, addonFileName) : (options.nativePath ?? undefined);
  // Loaded once, on first need: attaching the port (a Bonsai is cached — at activation
  // too, since the port's rank depends on it), a support read, the worker's spawn, or a
  // turn asking whether to provision. With nothing cached and no local turn, the addon
  // is never mapped. "Native" is claimed only when it really loads on this machine: a
  // worker that fell back to the wasm must not outrank a webview's WebGPU.
  let loaded: { module: BfiModule | null } | undefined;
  const loadNative = options.loadNative ?? ((file, onFailure) => loadNativeBfi<BfiModule>({ loadBfiNode }, file, onFailure));
  const onNativeFailure = options.onNativeFailure ?? ((error: unknown) => report(nativeFailureLine(error)));
  const nativeModule = (): BfiModule | null => (loaded ??= { module: loadNative(addon, onNativeFailure) }).module;
  const nativePath = (): string | undefined => (nativeModule() ? addon : undefined);
  const data: HostBfiWorkerData = {
    wasmPath: path.join(out, HOST_BFI_WASM_FILE),
    // The ONE machine store: what this host downloads, `bfi ls` lists and `bfi serve` serves.
    modelDir: options.modelStoreDir ?? defaultModelStoreDir(process.env, os.homedir()),
    deviceMemoryBytes: os.totalmem(),
  };
  const report = options.report ?? ((line: string) => console.error(line));
  // Once, before the first cache read: the files this host kept in its own folder move into
  // the shared store (a file already there stays; each failure is reported). An injected
  // store owns its own directory, so nothing is migrated into it unless asked.
  const defaultMigrate = (from: string, to: string) =>
    migrateModelStore(from, to, (e) => report(`[bfi] model store migration: ${e instanceof Error ? e.message : String(e)}`));
  const migrated = (options.migrate ?? (options.store ? async () => undefined : defaultMigrate))(
    legacyModelDir(options.storagePath),
    data.modelDir,
  ).catch((e: unknown) => report(`[bfi] model store migration failed: ${e instanceof Error ? e.message : String(e)}`))
    .then(async () => {
      const { bundledModels } = options;
      if (bundledModels) await seedModelStore(bundledModels.dir, data.modelDir, bundledModels.seeded, (e) => report(`[bfi] ${e instanceof Error ? e.message : String(e)}`));
    });
  const tenantRows = options.tenantRows ?? (() => []);
  const workspace = options.workspace ?? ((): SpanWorkspace => ({ tenantId: undefined }));
  const baseStore =
    options.store ??
    createFileModelStore(data.modelDir, undefined, {
      rows: tenantRows,
      spanHost: "vsix",
      // A catalog GGUF is verified against the hub API's LFS sha256; a failed lookup is reported and falls back.
      hubDigests: createHubLfsLookup((input, init) => fetch(input, init), (e) => report(`[bfi] hub LFS digest lookup failed: ${e instanceof Error ? e.message : String(e)}`)),
      ...(options.tenantFetch ? { tenantFetch: options.tenantFetch } : {}),
      ...(options.tenantManifest ? { manifestOf: options.tenantManifest } : {}),
      ...(options.postSpan ? { postSpan: options.postSpan, workspace } : {}),
    });
  const store = options.postSpan
    ? withTenantServeSpans(baseStore, {
        rowOf: (ref) => localCatalogModel(ref) ?? tenantRows().find((row) => row.ref === ref),
        post: options.postSpan,
        workspace,
      })
    : baseStore;
  /** Every model this host can have on disk: the catalog's files and the tenant's own. */
  const servedRows = (snapshot?: TenantCatalogSnapshot): LocalCatalogModel[] => [...ROWS, ...(snapshot?.rows ?? tenantRows()).filter((row) => row.runtime === "bfi")];
  const expertSizes = createExpertSizeReader({ store, engine: () => nativeModule()?.BfiEngine, report });
  const fitReports = createFitReportReader({ store, engine: () => nativeModule()?.BfiEngine, report });
  const spawnWorker = options.spawn ?? ((script, workerData) => new Worker(script, { workerData }));
  let detach: (() => void) | undefined;
  let disposed = false;
  // One opportunity per worker generation, before any real turn. Probes don't consume it.
  let used = false;
  /** The running worker, the experts' memory it was started with, and the tenant traces and workspace it last received (spawn data or a traces frame). */
  let live: { worker: Pick<Worker, "postMessage">; expertMemory: string | undefined; traces: string } | undefined;
  /** The models the running worker's GPU refused; a fresh worker tries them again. */
  const gpuRefused = new Set<string>();
  /** A tenant row listed after the spawn: hand the worker the new trace map, so its serve span rides the host's trace. */
  const pushTenantTraces = (): void => {
    if (!live) return;
    const now = { tenantTraces: tenantTracesOf(tenantRows()), workspace: workspace() };
    const traces = JSON.stringify(now);
    if (traces === live.traces) return;
    live.traces = traces;
    live.worker.postMessage({ type: HOST_BFI_TRACES_FRAME, ...now } satisfies HostBfiTracesFrame);
  };

  const worker = createEngineWorker({
    spawn(events): EngineWorkerHandle {
      const native = nativePath();
      // Each tenant artifact's host-memoized trace, so a row the worker rebuilds from an older
      // manifest (no trace) serves on the SAME trace as its route and download spans.
      const now = { tenantTraces: tenantTracesOf(tenantRows()), workspace: workspace() };
      const expertMemory = options.expertMemory?.();
      const spawned: HostBfiWorkerData = { ...data, ...(native ? { nativePath: native } : {}), ...(expertMemory ? { expertMemory } : {}), ...now };
      const w = spawnWorker(path.join(out, HOST_BFI_WORKER_FILE), spawned);
      const current = { worker: w, expertMemory, traces: JSON.stringify(now) };
      live = current;
      const gone = () => {
        if (live === current) {
          live = undefined;
          options.onActivity?.(undefined);
        }
      };
      // A tenant model's first-decode span is the host's to send (the worker holds no
      // credentials); every other frame is the engine protocol's.
      w.on("message", (message: unknown) => {
        if (isHostBfiSpanFrame(message)) options.postSpan?.(message.span, message.workspace ?? { tenantId: undefined });
        else if (isHostBfiActivity(message)) {
          if (live === current) options.onActivity?.(message);
        }
        else if (isHostBfiReportFrame(message)) report(message.line);
        else if (isHostBfiGpuRefusedFrame(message)) gpuRefused.add(message.ref);
        else events.onMessage(message);
      });
      w.on("error", (e: Error) => {
        gone();
        events.onGone(e.message);
      });
      w.on("exit", (code: number) => {
        gone();
        events.onGone(`exit ${code}`);
      });
      return { post: (message) => w.postMessage(message), terminate: () => void w.terminate() };
    },
    onMessage: (message) => {
      if ((message as { id?: unknown } | null)?.id !== HOST_BFI_PREWARM_ID) options.bridge.receive(message);
    },
    // The bridge keyed what was in flight by the stable port below.
    onStopped: () => {
      used = false;
      gpuRefused.clear();
      options.bridge.fail(port);
    },
    ...(options.idleMs !== undefined ? { idleMs: options.idleMs } : {}),
  });
  /** What the bridge holds: stable across worker generations. */
  const port: PageEnginePort = {
    post(message) {
      // Ahead of each request: the workspace can become known (the first token) with no session change.
      pushTenantTraces();
      if (message.type === "pageEngine.chat") used = true;
      worker.port().post(message);
    },
  };

  const run = async (): Promise<void> => {
    await migrated;
    // A downloaded tenant model attaches the port too; a LoRA adapter reads ready only with its base.
    const refs = servedRows().map((row) => row.ref);
    // Unreadable is UNKNOWN, never "no model": the port stays as it is, so a passing I/O error
    // cannot end the answer a worker is streaming.
    const ready = await store.anyReady(refs).catch((e: unknown) => {
      report(`[bfi] model cache unreadable: ${e instanceof Error ? e.message : String(e)}`);
      return undefined;
    });
    // Disposed while the cache was being read: attach nothing.
    if (disposed) return;
    // The rows may have changed since the worker spawned (a refresh follows every change).
    pushTenantTraces();
    if (ready && !detach) {
      detach = options.bridge.attach(port, {
        runtimes: RUNTIMES,
        probeTimeoutMs: HOST_BFI_PROBE_TIMEOUT_MS,
        ...(nativePath() ? { preferred: true } : {}),
      });
    } else if (ready === false && detach) {
      const d = detach;
      detach = undefined;
      d();
      worker.dispose();
    }
    worker.invalidate();
  };
  let inflight: Promise<void> | undefined;
  let queued: Promise<void> | undefined;

  const support = async (snapshot?: TenantCatalogSnapshot): Promise<LocalDeviceSupport> => {
    const native = nativeModule();
    if (!native) return withGpuRefused(await bfiSupportWithoutWasm(data.deviceMemoryBytes), gpuRefused);
    // The memory a running worker loads with is the one it was started with, whatever the setting says by now.
    const expertMemory = live ? live.expertMemory : options.expertMemory?.();
    const rows = servedRows(snapshot);
    const sizes = expertSizes(rows, snapshot);
    const device = await withExpertPaging(await native.BfiEngine.support(), () => sizes, expertMemory);
    // The engine's own plan of each downloaded file, so the fit stops estimating (an addon
    // without `fit` answers none, and the estimate stands).
    const fits = await fitReports(rows, snapshot, await sizes, expertMemory);
    return withGpuRefused(withFitReports(device, fits), gpuRefused);
  };

  // The app's native default embedder over the native addon, and the
  // model file it reads: the ONE resolver the agent runtime uses too.
  const embedding = createEmbeddingHost<BfiModule, BfiEmbedder>({
    native: nativeModule,
    store,
    modelDir: data.modelDir,
    createEmbedder: createBfiEmbedder,
  });

  const runtime: HostBfiRuntime = {
    async prewarm(pinned = false) {
      try {
        await (queued ?? inflight);
        // An attached native port wins over the webview. Host WASM is only a fallback.
        if (disposed || used || !detach || !nativePath()) return;
        const row = localCatalogModel(BFI_PREWARM_REF);
        if (!row || (await store.status(row.ref)) !== "ready") return;
        // Auto does not know the workload yet. Check for other cached choices without
        // probing or starting the native worker. An explicit Bonsai pin is unambiguous.
        if (!pinned && await store.anyReady(servedRows().map((m) => m.ref).filter((ref) => ref !== row.ref))) return;
        if (disposed || used || !detach) return;
        used = true;
        // The shared BFI worker skips busy/resident engines and cancels GPU priming on chat.
        worker.port().post({
          type: "pageEngine.chat", id: HOST_BFI_PREWARM_ID, runtime: "bfi",
          body: bfiPrewarmRequest(row.model, true),
        });
      } catch (e) {
        report(`[bfi] prewarm skipped: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    files: createModelFileServer(store, () => void runtime.refresh(), support),
    store,
    settled: migrated,
    embedder: () => embedding.embedder(),
    embeddingModelStamp: () => embedding.stamp(),
    embeddingRevision: () => embedding.revision(),
    get native() {
      return nativeModule() !== null;
    },
    support,
    pushTenantTraces,
    refresh() {
      if (!inflight) {
        inflight = run().finally(() => {
          inflight = undefined;
        });
        return inflight;
      }
      queued ??= inflight.then(() => {
        queued = undefined;
        return runtime.refresh();
      });
      return queued;
    },
    dispose() {
      disposed = true;
      runtime.files.dispose();
      const d = detach;
      detach = undefined;
      d?.();
      worker.dispose();
      embedding.dispose();
    },
  };

  void runtime.refresh();
  return runtime;
}
