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
import { createExpertSizeReader, createFileModelStore, createHubLfsLookup, loadNativeBfi, storedTenantRowsReader } from "@builderforce/agent-tools/node-bfi-host";
import { localCatalogModel } from "@seanhogg/builderforce-local-inference";
import { loadBfiNode } from "@seanhogg/bfi-node";
import { HOST_BFI_GPU_REFUSED_FRAME, HOST_BFI_PREWARM_ID, type HostBfiGpuRefusedFrame, type HostBfiWorkerData } from "./protocol";
import { createWorkerActivity } from "./workerActivity";
import { createWorkerSpans } from "./workerSpans";

const port = parentPort;
if (!port) throw new Error("bfiHostWorker must run in a worker thread");
const data = workerData as HostBfiWorkerData;
const spans = createWorkerSpans(data, (frame) => port.postMessage(frame));

const native = loadNativeBfi<BfiModule>({ loadBfiNode }, data.nativePath, (error) =>
  console.error("[bfi] the native engine did not load here; the wasm serves instead:", error),
);

// Handle host-specific messages once, before the protocol and lifecycle listeners.
const listeners = new Set<(message: unknown) => void>();
port.on("message", (message: unknown) => {
  if (spans.receive(message)) return;
  // The addon can fail to open here even when the extension host loaded it.
  if (!native && (message as { id?: unknown } | null)?.id === HOST_BFI_PREWARM_ID) {
    port.postMessage({ type: "pageEngine.end", id: HOST_BFI_PREWARM_ID });
    return;
  }
  for (const listener of listeners) listener(message);
});

const served = serveEngineWorker(
  {
    post: (message) => port.postMessage(message),
    listen: (onMessage) => {
      listeners.add(onMessage);
      return () => listeners.delete(onMessage);
    },
    onUncaught: (listener) => void process.on("unhandledRejection", (reason) => void listener(reason)),
  },
  // Read on the first request, after the engine below exists.
  () => [engine],
  undefined,
  { onFatal: forgetBfiWeb },
);

// The tenant models already in the shared store (`tenant/<artifactId>/` and its manifest.json):
// a `local/bfi/<tenant ref>` resolves to those files, read per call so a model the host
// downloads after this worker started serves without a restart.
const rows = storedTenantRowsReader(data.modelDir);
const rowOf = (ref: string) => localCatalogModel(ref) ?? rows().find((row) => row.ref === ref);

// `hubDigests`: an `hf-file` download is verified against the hub API's LFS sha256 first —
// the same lookup every other store host passes (parity with local-inference's download).
const store = createFileModelStore(data.modelDir, undefined, {
  rows,
  hubDigests: createHubLfsLookup(fetch, (error) => console.error("[bfi] hub LFS digest lookup failed:", error)),
});

// The first decode of each tenant model posts its `own_model.serve` span to the host (`workerSpans.ts`).
const engine = spans.wrap(
  createBfiEngine({
    loadBfi: async () => native ?? loadBfiWeb(readFileSync(data.wasmPath)),
    store,
    rows,
    expertSizes: createExpertSizeReader({ store, engine: () => native?.BfiEngine }),
    deviceMemoryBytes: data.deviceMemoryBytes,
    // Native: the GPU (wgpu) and the CPU. Wasm: the CPU only — the webview's worker is the
    // one that serves WebGPU then.
    backends: native ? ["webgpu", "cpu"] : ["cpu"],
    ...(native ? { supportFromEngine: true } : {}),
    preferCpuStartup: !!native && process.platform === "win32" && process.arch === "x64",
    ...createWorkerActivity(!!native, (frame) => port.postMessage(frame)),
    ...(data.expertMemory !== undefined ? { expertMemory: data.expertMemory } : {}),
    onTrap: (error) => served.fatal(error),
    onGpuRefused: (ref) => port.postMessage({ type: HOST_BFI_GPU_REFUSED_FRAME, ref } satisfies HostBfiGpuRefusedFrame),
  }),
  rowOf,
);
