/**
 * THE poster of the editor's Own Model spans (docs/specs/own-model.md §4a) — the host's
 * `own_model.serve` spans (`tenantServeSpans.ts`) and the editor's `own_model.route` decisions
 * (`models/tenantRoleModels.ts`) — to the platform's span ingest, `POST /api/telemetry/spans`
 * (it accepts `attributes`), through the extension's authenticated API client. Honours the
 * user's telemetry setting; a send that fails is REPORTED to the output channel and dropped,
 * never retried and never thrown into the work it measured.
 *
 * ONE poster per extension host: activation creates it and installs it
 * ({@link installOwnModelSpanPoster}); every emitter posts through {@link postOwnModelSpan}.
 */
import * as vscode from "vscode";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { authedRaw } from "../bfApi/transport";
import { outboxSecrets } from "../sync/outboxStorage";
import { messageOf } from "../shared/messageOf";

const SPANS_PATH = "/api/telemetry/spans";

export type OwnModelSpanPoster = (span: OwnModelSpan) => void;

export function createOwnModelSpanPoster(report: (line: string) => void): OwnModelSpanPoster {
  return (span) => {
    if (!vscode.env.isTelemetryEnabled) return;
    void (async () => {
      const r = await authedRaw<unknown>(await outboxSecrets(), SPANS_PATH, { method: "POST", body: JSON.stringify([span]) });
      if (r.status >= 400) throw new Error(`${SPANS_PATH} → HTTP ${r.status}`);
    })().catch((error: unknown) => report(`[own-model] ${span.kind} span not sent: ${messageOf(error)}`));
  };
}

let installed: OwnModelSpanPoster | undefined;

/** Install the host's poster (activation); returns the uninstall. */
export function installOwnModelSpanPoster(poster: OwnModelSpanPoster): () => void {
  installed = poster;
  return () => {
    if (installed === poster) installed = undefined;
  };
}

/** Post through the installed poster; a no-op before activation installs one. */
export function postOwnModelSpan(span: OwnModelSpan): void {
  installed?.(span);
}
