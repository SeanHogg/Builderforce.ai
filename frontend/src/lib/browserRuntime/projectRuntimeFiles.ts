import { base64ToBytes } from '../base64Bytes';
import { recordedFailure } from '../reportError';

export const WASM_DATA_URL = 'data:application/wasm;base64,';

/** A text-backed workspace can carry a prebuilt module as a typed data URL at its .wasm path. */
export function projectRuntimeFiles(files: Record<string, string>): Record<string, string | Uint8Array> {
  const mounted: Record<string, string | Uint8Array> = { ...files };
  for (const [path, source] of Object.entries(files)) {
    if (!path.endsWith('.wasm') || !source.startsWith(WASM_DATA_URL)) continue;
    try {
      mounted[path] = base64ToBytes(source.slice(WASM_DATA_URL.length));
    } catch (error) {
      // Preserve invalid input so the provider reports its normal invalid-module diagnostic.
      recordedFailure('Decoding a prebuilt module', undefined)(error);
    }
  }
  return mounted;
}
