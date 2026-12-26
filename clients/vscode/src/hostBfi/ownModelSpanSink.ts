/**
 * THE seam every Own Model span emitter posts through (docs/specs/own-model.md §4a): the one
 * installed poster and {@link postOwnModelSpan}. Deliberately free of `vscode` and of the
 * authenticated transport, so a pure decision module (`models/tenantRoleModels.ts`, reached from
 * `modelState.ts` and `modelRouting.ts`) can emit spans without loading the extension host's API
 * client at import time. The live poster (`ownModelSpanPoster.ts`) is created and installed at
 * activation (`installOwnModelHost.ts`).
 */
import type { SpanWorkspace } from "@builderforce/agent-tools/node-bfi-host";
import type { OwnModelSpan } from "@builderforce/model-artifact";

/** `startedIn`: the workspace the span's stage started in; omitted only by a decision posted as it is made. */
export type OwnModelSpanPoster = (span: OwnModelSpan, startedIn?: SpanWorkspace) => void;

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
