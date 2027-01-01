/**
 * What the extension host hands its `bfi` worker. Every frame between them is
 * brain-embedded's: the page-engine frames and the engine-worker lifecycle's
 * (`engineWorker.invalidate` / `engineWorker.fatal`) — except the frames below: the span,
 * report and GPU-refused frames, worker to host only, and the tenant-traces frame, host to worker only.
 *
 * Pure — no Node imports — shared by `runtime.ts` and `worker.ts`.
 */
import type { SpanWorkspace } from "@builderforce/agent-tools/node-bfi-host";
import type { BfiExpertsInfo } from "@seanhogg/builderforce-brain-embedded";

/** Private worker request, outside the webview bridge's request namespace. */
export const HOST_BFI_PREWARM_ID = "hostBfi.prewarm";

export interface HostBfiWorkerData {
  /** Absolute path of the vendored `bfi_web_bg.wasm` copied beside the bundle. */
  wasmPath: string;
  /** Absolute path of the native engine (`out/bfi_node.<platform>-<arch>.node`), when this build ships one
   *  for this platform — preferred over the wasm (`@builderforce/agent-tools/node-bfi-host`). */
  nativePath?: string;
  /** The machine model store shared with `bfi ls` / `bfi serve` (`defaultModelStoreDir`). */
  modelDir: string;
  /** `os.totalmem()` — the worker's wasm cannot read the machine's RAM itself. */
  deviceMemoryBytes: number;
  /** The memory the native engine gives a mixture-of-experts model's experts (`auto`, `all`, `24GiB`); unset, the engine's own rule. */
  expertMemory?: string;
  /**
   * Each tenant artifact's journey trace as the host memoized it (`tenantTraceId`), by artifact
   * id, at spawn (later changes arrive as {@link HostBfiTracesFrame}): a row the worker rebuilds from an older manifest (no `traceId`) rides it, so its
   * serve span joins the host's route and download spans instead of minting a trace per spawn.
   */
  tenantTraces?: Record<string, string>;
  /** The workspace in use at the spawn (later changes arrive as {@link HostBfiTracesFrame}). */
  workspace?: SpanWorkspace;
}

/**
 * A frame of the worker's own beside brain-embedded's: a finished `own_model.serve` span
 * of a tenant model's first decode (`tenantServeSpans.ts`). The worker has no API client, so
 * the host posts it (`ownModelSpanPoster.ts`); the host consumes the frame and never hands it to
 * the page-engine bridge.
 */
export const HOST_BFI_SPAN_FRAME = "hostBfi.ownModelSpan";

export interface HostBfiSpanFrame {
  type: typeof HOST_BFI_SPAN_FRAME;
  span: import("@builderforce/model-artifact").OwnModelSpan;
  /** The workspace the decode started in: the host posts the span for it, whichever is in use by then. */
  workspace?: SpanWorkspace;
}

/** Actual serving backend after placement and retries. */
export const HOST_BFI_ACTIVITY = "hostBfi.activity";
export interface HostBfiActivity {
  type: typeof HOST_BFI_ACTIVITY;
  native: boolean;
  backend: "cpu" | "webgpu" | undefined;
  /** Where the experts of the model that answers are, when it has some (the engine's `info.experts`). */
  experts?: BfiExpertsInfo;
}

export function isHostBfiActivity(message: unknown): message is HostBfiActivity {
  const frame = message as Partial<HostBfiActivity> | null;
  return frame?.type === HOST_BFI_ACTIVITY && typeof frame.native === "boolean"
    && (frame.backend === undefined || frame.backend === "cpu" || frame.backend === "webgpu");
}

/** A line for the BuilderForce output channel. */
export const HOST_BFI_REPORT_FRAME = "hostBfi.report";

export interface HostBfiReportFrame {
  type: typeof HOST_BFI_REPORT_FRAME;
  line: string;
}

export function isHostBfiReportFrame(message: unknown): message is HostBfiReportFrame {
  const frame = message as { type?: unknown; line?: unknown } | null | undefined;
  return frame?.type === HOST_BFI_REPORT_FRAME && typeof frame.line === "string";
}

/**
 * The worker's GPU refused a model (`BfiEngineOptions.onGpuRefused`). The picker reads the host's
 * support record, not the worker's, so the host adds the ref to it and the row's badge says CPU.
 */
export const HOST_BFI_GPU_REFUSED_FRAME = "hostBfi.gpuRefused";

export interface HostBfiGpuRefusedFrame {
  type: typeof HOST_BFI_GPU_REFUSED_FRAME;
  ref: string;
}

export function isHostBfiGpuRefusedFrame(message: unknown): message is HostBfiGpuRefusedFrame {
  const frame = message as { type?: unknown; ref?: unknown } | null | undefined;
  return frame?.type === HOST_BFI_GPU_REFUSED_FRAME && typeof frame.ref === "string";
}

/**
 * The host's ONE frame to its worker beside brain-embedded's: the tenant artifacts' journey
 * traces and the workspace in use, re-sent whenever either changes after the spawn (a model listed
 * later, a switch), so a
 * row the worker rebuilds from an older manifest still serves on the host's trace. The worker
 * replaces its whole map with it and never hands it to the engine protocol.
 */
export const HOST_BFI_TRACES_FRAME = "hostBfi.tenantTraces";

export interface HostBfiTracesFrame {
  type: typeof HOST_BFI_TRACES_FRAME;
  tenantTraces: Record<string, string>;
  workspace?: SpanWorkspace;
}

export function isHostBfiTracesFrame(message: unknown): message is HostBfiTracesFrame {
  return (
    !!message &&
    typeof message === "object" &&
    (message as { type?: unknown }).type === HOST_BFI_TRACES_FRAME &&
    typeof (message as { tenantTraces?: unknown }).tenantTraces === "object" &&
    (message as { tenantTraces?: unknown }).tenantTraces !== null
  );
}

/** The worker's trace map and workspace: seeded from its spawn data, replaced whole by each {@link HostBfiTracesFrame}. */
export function createTenantTraceMap(initial: Record<string, string> | undefined, startedIn?: SpanWorkspace): {
  traceOf(artifactId: string): string | undefined;
  /** The workspace the host last named; its `tenantId` is undefined when it named none. */
  workspace(): SpanWorkspace;
  /** Take `message` when it is a traces frame (true: consumed, not for the engine). */
  receive(message: unknown): boolean;
} {
  let traces: Record<string, string> = { ...initial };
  let workspace: SpanWorkspace = startedIn ?? { tenantId: undefined };
  return {
    traceOf: (artifactId) => (Object.prototype.hasOwnProperty.call(traces, artifactId) ? traces[artifactId] : undefined),
    workspace: () => workspace,
    receive(message) {
      if (!isHostBfiTracesFrame(message)) return false;
      traces = { ...message.tenantTraces };
      workspace = message.workspace ?? { tenantId: undefined };
      return true;
    },
  };
}

export function isHostBfiSpanFrame(message: unknown): message is HostBfiSpanFrame {
  return (
    !!message &&
    typeof message === "object" &&
    (message as { type?: unknown }).type === HOST_BFI_SPAN_FRAME &&
    typeof (message as { span?: unknown }).span === "object" &&
    (message as { span?: unknown }).span !== null
  );
}
