/** What a native engine that did not load means for the editor (OWN-G041). No `vscode` import. */
import { messageOf } from "../shared/messageOf";

/** The `code` that `loadBfiNode` puts on its error when its `index.js` and the `.node` file come from different builds. */
export const ADDON_MISMATCH_CODE = "addon_mismatch";

/** Reinstalling the extension repairs it: the two halves of the engine come from different builds. */
export function isAddonMismatch(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === ADDON_MISMATCH_CODE;
}

/** The log line for the failure. */
export function nativeFailureLine(error: unknown): string {
  return `[bfi] the native engine did not load; the host worker runs the wasm: ${messageOf(error)}`;
}
