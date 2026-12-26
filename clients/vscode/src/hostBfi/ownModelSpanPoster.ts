/**
 * THE poster of the editor's Own Model spans (docs/specs/own-model.md §4a) — the host's
 * `own_model.serve` spans (`tenantServeSpans.ts`) and the editor's `own_model.route` decisions
 * (`models/tenantRoleModels.ts`) — to the platform's span ingest, `POST /api/telemetry/spans`
 * (it accepts `attributes`), through the extension's authenticated API client. Honours the
 * user's telemetry setting; a send that fails is REPORTED to the output channel and dropped,
 * never retried and never thrown into the work it measured.
 *
 * A span belongs to the workspace its stage STARTED in, which the emitter captured
 * ({@link currentSpanWorkspace}) and passes back. The request is pinned to it: once another
 * workspace is in use the transport refuses it, so the span is reported, never filed under the
 * other one. A stage that started with no workspace known is refused the same way. Only a
 * decision made as it is posted (the route span) omits it: the workspace of that moment is its own.
 *
 * ONE poster per extension host: activation creates it and installs it
 * (`installOwnModelSpanPoster`); every emitter posts through `postOwnModelSpan` — both in
 * `ownModelSpanSink.ts`, which loads neither `vscode` nor the transport.
 */
import * as vscode from "vscode";
import type { SpanWorkspace } from "@builderforce/agent-tools/node-bfi-host";
import { authedRaw, isWorkspaceParked } from "../bfApi/transport";
import { workspaceTenantId } from "../bfApi/session";
import { outboxSecrets } from "../sync/outboxStorage";
import { messageOf } from "../shared/messageOf";
import type { OwnModelSpanPoster } from "./ownModelSpanSink";

// Activation (`installOwnModelHost.ts`) creates and installs the poster from this one module.
export { installOwnModelSpanPoster } from "./ownModelSpanSink";

const SPANS_PATH = "/api/telemetry/spans";

/** The workspace in use now: a stage asks as it starts. */
export const currentSpanWorkspace = (): SpanWorkspace => ({ tenantId: workspaceTenantId() });

export function createOwnModelSpanPoster(report: (line: string) => void): OwnModelSpanPoster {
  return (span, { tenantId } = currentSpanWorkspace()) => {
    if (!vscode.env.isTelemetryEnabled) return;
    void (async () => {
      if (tenantId === undefined) throw new Error("no workspace was known when it started");
      const request = { method: "POST", body: JSON.stringify([span]), asTenant: tenantId };
      const r = await authedRaw<unknown>(await outboxSecrets(), SPANS_PATH, request).catch((error: unknown) => {
        // Refused while that workspace IS the one in use: it is parked, and the transport's error says why.
        throw isWorkspaceParked(error) && workspaceTenantId() !== tenantId ? new Error(`it was measured in workspace #${tenantId}, which is not the one in use now`) : error;
      });
      if (r.status >= 400) throw new Error(`${SPANS_PATH} → HTTP ${r.status}`);
    })().catch((error: unknown) => report(`[own-model] ${span.kind} span not sent: ${messageOf(error)}`));
  };
}
