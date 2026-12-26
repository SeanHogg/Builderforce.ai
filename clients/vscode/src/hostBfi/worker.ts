/**
 * The extension host's `bfi` worker (a `worker_threads` entry, `out/bfiHostWorker.js`):
 * The native `bfi` engine behind the SAME `bfi` page-engine adapter a page runs, over the host's
 * file cache — served with brain-embedded's ONE engine-worker half (`serveEngineWorker`):
 * the page-engine frames, the INVALIDATE frame, and a FATAL frame when the engine traps —
 * reported by the engine or surfacing as an unhandled rejection (the host then starts a
 * fresh worker).
 *
 * The engine is the NATIVE addon when this build ships one for this platform and it
 * loads (`@builderforce/agent-tools/node-bfi-host`): native wgpu for the GPU, every core for the CPU, so it
 * serves both backends. Otherwise the vendored `bfi-web` wasm, CPU only and
 * single-threaded (Node has no WebGPU, and `worker_threads` provides no `Worker` global
 * for wasm-bindgen-rayon's pool).
 *
 * A worker, not the extension host's thread: decoding blocks for each token, and the
 * extension host must keep answering the editor.
 */
import { readFileSync } from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import { createBfiEngine, forgetBfiWeb, loadBfiWeb, serveEngineWorker, type BfiModule } from "@seanhogg/builderforce-brain-embedded/bfi";
import { createFileModelStore, createHubLfsLookup, loadNativeBfi, storedTenantRowsReader } from "@builderforce/agent-tools/node-bfi-host";
import { formatLocalModelRef, localCatalogModel } from "@seanhogg/builderforce-local-inference";
import { loadBfiNode } from "@seanhogg/bfi-node";
import { createTenantTraceMap, HOST_BFI_GPU_REFUSED_FRAME, HOST_BFI_SPAN_FRAME, type HostBfiGpuRefusedFrame, type HostBfiSpanFrame, type HostBfiWorkerData } from "./protocol";
import { withTenantDecodeSpans } from "./tenantServeSpans";

const port = parentPort;
if (!port) throw new Error("bfiHostWorker must run in a worker thread");
const data = workerData as HostBfiWorkerData;
// The host's tenant traces and workspace: seeded at spawn, replaced whenever either changes there.
const traces = createTenantTraceMap(data.tenantTraces, data.workspace);

const served = serveEngineWorker(
  {
    post: (message) => port.postMessage(message),
    listen: (onMessage) => {
      // The traces frame is this worker's own; every other frame is the engine protocol's.
      const listener = (message: unknown) => {
        if (!traces.receive(message)) onMessage(message);
      };
      port.on("message", listener);
      return () => port.off("message", listener);
    },
    onUncaught: (listener) => void process.on("unhandledRejection", (reason) => void listener(reason)),
  },
  // Read on the first request, after the engine below exists.
  () => [engine],
  undefined,
  { onFatal: forgetBfiWeb },
);

const native = loadNativeBfi<BfiModule>({ loadBfiNode }, data.nativePath, (error) =>
  console.error("[bfi] the native engine did not load here; the wasm serves instead:", error),
);

// The tenant models already in the shared store (`tenant/<artifactId>/` and its manifest.json):
// a `local/bfi/<tenant ref>` resolves to those files, read per call so a model the host
// downloads after this worker started serves without a restart.
const rows = storedTenantRowsReader(data.modelDir);
const rowOf = (ref: string) => localCatalogModel(ref) ?? rows().find((row) => row.ref === ref);

// The first decode of each tenant model posts its `own_model.serve` span to the host, which
// forwards it to the span ingest (the worker holds no credentials).
const engine = withTenantDecodeSpans(
  createBfiEngine({
    loadBfi: async () => native ?? loadBfiWeb(readFileSync(data.wasmPath)),
    // `hubDigests`: an `hf-file` download is verified against the hub API's LFS sha256 first —
    // the same lookup every other store host passes (parity with local-inference's download).
    store: createFileModelStore(data.modelDir, undefined, {
      rows,
      hubDigests: createHubLfsLookup(fetch, (error) => console.error("[bfi] hub LFS digest lookup failed:", error)),
    }),
    rows,
    deviceMemoryBytes: data.deviceMemoryBytes,
    // Native: the GPU (wgpu) and the CPU. Wasm: the CPU only — the webview's worker is the
    // one that serves WebGPU then.
    backends: native ? ["webgpu", "cpu"] : ["cpu"],
    ...(native ? { supportFromEngine: true } : {}),
    onTrap: (error) => served.fatal(error),
    onGpuRefused: (ref) => port.postMessage({ type: HOST_BFI_GPU_REFUSED_FRAME, ref } satisfies HostBfiGpuRefusedFrame),
  }),
  {
    rowOf,
    ref: (model) => formatLocalModelRef("bfi", model),
    // An older manifest carries no trace: ride the one the host memoized for the artifact.
    traceOf: traces.traceOf,
    workspace: traces.workspace,
    post: (span, workspace) => port.postMessage({ type: HOST_BFI_SPAN_FRAME, span, workspace } satisfies HostBfiSpanFrame),
  },
);
