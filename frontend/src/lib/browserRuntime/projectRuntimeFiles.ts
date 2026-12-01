import { base64ToBytes, WASM_DATA_URL } from '../base64Bytes';


/** A text-backed workspace can carry a prebuilt module as a typed data URL at its .wasm path. */
export function projectRuntimeFiles(files: Record<string, string>): Record<string, string | Uint8Array> {
  const mounted: Record<string, string | Uint8Array> = { ...files };
  for (const [path, source] of Object.entries(files)) {
    if (!path.endsWith('.wasm') || !source.startsWith(WASM_DATA_URL)) continue;
    try {
      mounted[path] = base64ToBytes(source.slice(WASM_DATA_URL.length));
    } catch {
      // Let the provider report invalid modules with its normal diagnostic.
      mounted[path] = source;
    }
  }
  return mounted;
}
