/**
 * THE poster of the editor's Own Model spans (docs/specs/own-model.md §4a) — the host's
 * `own_model.serve` spans (`tenantServeSpans.ts`) and the editor's `own_model.route` decisions
 * (`models/tenantRoleModels.ts`) — to the platform's span ingest, `POST /api/telemetry/spans`
 * (it accepts `attributes`), through the extension's authenticated API client. Honours the
 * user's telemetry setting; a send that fails is REPORTED to the output channel and dropped,
 * never retried and never thrown into the work it measured.
 *
 * ONE poster per extension host: activation creates it and installs it
 * (`installOwnModelSpanPoster`); every emitter posts through `postOwnModelSpan` — both in
 * `ownModelSpanSink.ts`, which loads neither `vscode` nor the transport.
 */
import * as vscode from "vscode";
import { authedRaw } from "../bfApi/transport";
import { outboxSecrets } from "../sync/outboxStorage";
import { messageOf } from "../shared/messageOf";
import type { OwnModelSpanPoster } from "./ownModelSpanSink";

// Activation (`installOwnModelHost.ts`) creates and installs the poster from this one module.
export { installOwnModelSpanPoster } from "./ownModelSpanSink";

const SPANS_PATH = "/api/telemetry/spans";

export function createOwnModelSpanPoster(report: (line: string) => void): OwnModelSpanPoster {
  return (span) => {
    if (!vscode.env.isTelemetryEnabled) return;
    void (async () => {
      const r = await authedRaw<unknown>(await outboxSecrets(), SPANS_PATH, { method: "POST", body: JSON.stringify([span]) });
      if (r.status >= 400) throw new Error(`${SPANS_PATH} → HTTP ${r.status}`);
    })().catch((error: unknown) => report(`[own-model] ${span.kind} span not sent: ${messageOf(error)}`));
  };
}
