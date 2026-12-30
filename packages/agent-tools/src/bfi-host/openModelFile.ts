/**
 * One model file on this machine: its size, its stamp, and its bytes opened for the engine. What a store's
 * files ARE (which model, whether it is ready) is `modelFiles.ts`.
 *
 * Node only (fs, streams).
 */
import { once } from 'node:events';
import { createReadStream, promises as fs, statSync } from 'node:fs';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import type { HfOpenedModel } from '@seanhogg/builderforce-local-inference/model-store';
import { READ_CHUNK_BYTES } from './fileDigest.js';
import { isMissing, messageOf, reportStoreProblem } from './partFile.js';

/** The file's size; 0 when it is not a file. One that cannot be read counts as absent too, and is reported. */
export async function sizeOf(file: string): Promise<number> {
    try {
        const stat = await fs.stat(file);
        return stat.isFile() ? stat.size : 0;
    } catch (e) {
        if (!isMissing(e)) reportStoreProblem(`[bfi] ${file} could not be read: ${messageOf(e)}`);
        return 0;
    }
}

/** The stamp of one model file, `<path>@<save time>`; undefined when it is not a file. */
export function fileStamp(file: string): string | undefined {
    try {
        const stat = statSync(file);
        return stat.isFile() ? `${file}@${Math.floor(stat.mtimeMs)}` : undefined;
    } catch (e) {
        if (!isMissing(e)) reportStoreProblem(`[bfi] ${file} could not be read: ${messageOf(e)}`);
        return undefined;
    }
}

/**
 * The file's bytes, and its absolute path for an engine that reads the weights itself (`HfOpenedModel.path`).
 * 4 MiB reads: one bridge round trip per chunk when the webview pulls them.
 */
export async function openModelFile(ref: string, file: string): Promise<HfOpenedModel> {
    const bytes = await sizeOf(file);
    if (bytes === 0) throw new Error(`model_not_downloaded: ${ref}`);
    const read = createReadStream(file, { highWaterMark: READ_CHUNK_BYTES });
    // Open before it is handed out: the stream's file is the one there now, whatever is renamed over it later.
    await once(read, 'open');
    return { stream: Readable.toWeb(read) as unknown as ReadableStream<Uint8Array>, bytes, path: path.resolve(file) };
}
