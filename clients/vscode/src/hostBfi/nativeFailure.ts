/** What a native engine that did not load means for the editor (OWN-G041). No `vscode` import. */
import { messageOf } from "../shared/messageOf";

/**
 * The `code` for an `index.js` and a `.node` file that come from different builds. The engine vendored today
 * (`packages/bfi-node`) and every released one put no code on their error, so until one does, a mismatch reads as any
 * other failure and the reinstall advice is not given.
 */
export const ADDON_MISMATCH_CODE = "addon_mismatch";

/** Reinstalling the extension repairs it: the two halves of the engine come from different builds. */
export function isAddonMismatch(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === ADDON_MISMATCH_CODE;
}

const WARNED_VERSION_KEY = "bfi.nativeFailureWarnedVersion";

/** Whether this machine still has to be told, which this call then records: once per extension version, whatever the window. */
export function firstNativeFailureOf(
  version: string,
  seen: { get(key: string): unknown; update(key: string, value: string): PromiseLike<void> },
  report: (line: string) => void,
): boolean {
  if (seen.get(WARNED_VERSION_KEY) === version) return false;
  seen.update(WARNED_VERSION_KEY, version).then(undefined, (e: unknown) => report(`[bfi] the engine warning was not recorded and may repeat: ${messageOf(e)}`));
  return true;
}

/** The log line for the failure. */
export function nativeFailureLine(error: unknown): string {
  return `[bfi] the native engine did not load; the host worker runs the wasm: ${messageOf(error)}`;
}
