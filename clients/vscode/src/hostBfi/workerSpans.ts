/**
 * The worker's half of the first-decode spans: what the host told it (each artifact's trace, the
 * workspace in use; `protocol.ts`), the decode wrapper reading both (`tenantServeSpans.ts`), and the
 * frames that hand a finished span, or why there is none, back. Apart from `worker.ts`, which runs only in a worker thread,
 * so the wiring itself is what the tests run.
 */
import { formatLocalModelRef } from "@seanhogg/builderforce-local-inference";
import { createTenantTraceMap, HOST_BFI_REPORT_FRAME, HOST_BFI_SPAN_FRAME, type HostBfiReportFrame, type HostBfiSpanFrame, type HostBfiWorkerData } from "./protocol";
import { withTenantDecodeSpans, type ChatEngine, type TenantServeSpanDeps } from "./tenantServeSpans";

export interface WorkerSpans {
  /** Take `message` when it is the host's traces frame (true: consumed, not for the engine). */
  receive(message: unknown): boolean;
  /** `engine` with the first decode of each tenant model posted to the host, which sends it (the worker holds no credentials). */
  wrap<E extends ChatEngine>(engine: E, rowOf: TenantServeSpanDeps["rowOf"]): E;
}

export function createWorkerSpans(
  data: Pick<HostBfiWorkerData, "tenantTraces" | "workspace">,
  postFrame: (frame: HostBfiSpanFrame | HostBfiReportFrame) => void,
  report: (line: string) => void = (line) => postFrame({ type: HOST_BFI_REPORT_FRAME, line }),
): WorkerSpans {
  // Seeded at spawn, replaced whenever either changes on the host.
  const host = createTenantTraceMap(data.tenantTraces, data.workspace);
  return {
    receive: host.receive,
    wrap: (engine, rowOf) =>
      withTenantDecodeSpans(engine, {
        rowOf,
        ref: (model) => formatLocalModelRef("bfi", model),
        // An older manifest carries no trace: ride the one the host memoized for the artifact.
        traceOf: host.traceOf,
        workspace: host.workspace,
        post: (span, workspace) => postFrame({ type: HOST_BFI_SPAN_FRAME, span, workspace }),
        report,
      }),
  };
}
