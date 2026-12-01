import { bytesToBase64 } from '../base64Bytes';
import { WASM_DATA_URL } from './projectRuntimeFiles';

/** Preserve a prebuilt module read from binary storage in the editor's string-valued file map. */
export async function readWasmFileContent(res: Response): Promise<string> {
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes[0] === 0 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) {
    return WASM_DATA_URL + bytesToBase64(bytes);
  }
  return new TextDecoder().decode(bytes);
}
