/**
 * Read a whole journal file into ONE buffer allocated up front: positional chunked reads straight into it, the thread
 * given back between chunks. No `Buffer.concat`, no string conversion of the file, and no read-to-EOF that grows by
 * guesswork (`FileHandle.readFile` on a 100 MB journal took 90 s on a loaded host). No `vscode` import.
 */

import type { FileHandle } from "node:fs/promises";

/** Bytes per read: big enough to be a few dozen reads for 100 MB, small enough to be one bounded slice of work. */
export const READ_CHUNK_BYTES = 8 * 1024 * 1024;

export async function readFileInChunks(handle: FileHandle, size: number, pause: () => Promise<void>, chunkBytes: number = READ_CHUNK_BYTES, start = 0): Promise<Buffer> {
  const bytes = Buffer.allocUnsafe(size);
  let filled = 0;
  while (filled < size) {
    const { bytesRead } = await handle.read(bytes, filled, Math.min(chunkBytes, size - filled), start + filled);
    if (bytesRead === 0) break; // the file shrank since the stat: what is there is what is read
    filled += bytesRead;
    await pause();
  }
  return filled === size ? bytes : bytes.subarray(0, filled);
}
