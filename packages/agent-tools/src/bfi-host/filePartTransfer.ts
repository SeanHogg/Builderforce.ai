/**
 * ONE file of a model into the machine store (`modelFiles.ts`): fetched to its OWN part file
 * (`partFile.ts`), counted, verified against its digest WHILE it streams, and renamed over the
 * target only once every byte arrived and matched.
 *
 * The digest source is the ONE switch (`downloadDigestSourceOf`): an artifact file against its
 * manifest entry, a Hugging Face file against the hub's LFS sha256 (else its size). The verified
 * part is ALWAYS renamed over the target — rename is atomic and only verified bytes are ever
 * renamed — so a stale or corrupt file of the same size already there never wins over the bytes
 * just verified. An artifact file already on disk that verifies in place is kept without a fetch.
 *
 * Node only (fs, streams).
 */
import { createWriteStream, promises as fs } from 'node:fs';
import * as path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { cancelBodyThenThrow, createArtifactDigestVerifier, expectedDownloadDigest, type ArtifactFile, type ExpectedArtifactDigest } from '@builderforce/model-artifact';
import { downloadDigestSourceOf, type HubLfsLookup } from '@seanhogg/builderforce-local-inference/model-store';
import { partFileOf, renameOverTarget, sweepOrphanParts, type ListedPartFolders, type RenameRetry } from './partFile.js';
import { fileMatches, nodeSha256, verifiedInPlace } from './tenantDownload.js';

/** One file a model is made of: where it lands and how its bytes are fetched. */
export interface FilePart {
    /** Absolute path in the store. */
    target: string;
    fetch(signal: AbortSignal | undefined): Promise<Response>;
    /** The bytes to expect when the response states no length (0 = no check). */
    fallbackBytes: number;
    /** A Hugging Face file: verified against the hub's LFS sha256 (`expectedHubFileDigest`). */
    hubFile?: { repo: string; path: string };
    /** Rejects when `target` is not safe to write. Run before its folder is made and again before the
     *  rename: a long transfer leaves time for a folder to become a link out of the store. */
    check?: () => Promise<unknown>;
}

/** Where the file's digest comes from: an artifact file's manifest entry, and the hub's LFS lookup. */
export interface PartDigestSource {
    hubDigests?: HubLfsLookup;
    /** The artifact manifest entry (a tenant file); absent for a catalog file. */
    entry?: ArtifactFile;
    /** Receives the file's resolved digest as soon as it is known (the download span's `digestAlg`). */
    resolved?: ExpectedArtifactDigest[];
    /** The folders this model's download already listed for orphaned parts. */
    listed?: ListedPartFolders;
}

/**
 * Fetch `part` and land it, verified. `onBytes(loaded, total)` hears each chunk (`total` 0 = the
 * length is unknown). Resolves with the file's byte count; a short, long or mismatching file
 * rejects and leaves nothing behind. `retry` is the rename's Windows backoff (`partFile.ts`
 * `RenameRetry`), injectable so a test never waits on real timers.
 */
export async function transferPart(
    part: FilePart,
    onBytes: (loaded: number, total: number) => void,
    signal: AbortSignal | undefined,
    digests: PartDigestSource = {},
    retry: RenameRetry = {},
): Promise<number> {
    const file = part.target;
    await part.check?.();
    await fs.mkdir(path.dirname(file), { recursive: true });
    await sweepOrphanParts(file, digests.listed ? { listed: digests.listed } : {});
    const kept = digests.entry ? await verifiedInPlace(file, digests.entry) : undefined;
    if (kept) {
        digests.resolved?.push(kept);
        onBytes(kept.bytes, kept.bytes);
        return kept.bytes;
    }
    // Resolved BEFORE the fetch: an artifact file with no digest is refused without opening a
    // body; a hub file takes its LFS sha256, else its size.
    const source = await downloadDigestSourceOf({ artifactFile: digests.entry, hubFile: part.hubFile }, digests.hubDigests, part.fallbackBytes);
    const res = await part.fetch(signal);
    // Nothing will read a refused body: it is released before the refusal propagates (`cancelBodyThenThrow`).
    if (!res.ok || !res.body) return cancelBodyThenThrow(res, new Error(`download_failed: HTTP ${res.status}`));
    let expected: ExpectedArtifactDigest | undefined;
    try {
        expected = expectedDownloadDigest(source, res.headers);
    } catch (e) {
        return cancelBodyThenThrow(res, e);
    }
    if (expected) digests.resolved?.push(expected);
    const verifier = expected ? createArtifactDigestVerifier(expected, nodeSha256) : undefined;
    const total = Number(res.headers.get('content-length')) || expected?.bytes || part.fallbackBytes;
    let loaded = 0;
    const counter = new Transform({
        transform(chunk: Buffer, _encoding, done) {
            loaded += chunk.byteLength;
            verifier?.update(chunk);
            onBytes(loaded, total);
            done(null, chunk);
        },
    });
    const tmp = partFileOf(file);
    try {
        await pipeline(Readable.fromWeb(res.body as unknown as NodeReadableStream), counter, createWriteStream(tmp, { flags: 'wx' }), signal ? { signal } : {});
        if (total > 0 && loaded !== total) throw new Error(`download_incomplete: ${loaded} of ${total} bytes`);
        // A mismatch throws here: the finally below deletes the part file, nothing is renamed.
        await verifier?.finish();
        await part.check?.();
        // ALWAYS over the target: whatever was there (another process's copy, a stale or corrupt
        // file) is replaced by the bytes just verified, atomically. A target held open (Windows
        // EPERM/EBUSY/EACCES — an engine serving it) that verifies against the same `expected`
        // stands; one that does not is the refusal.
        await renameOverTarget(tmp, file, expected ? async () => (await fileMatches(file, expected)) === 'match' : undefined, retry);
        return loaded;
    } finally {
        await fs.rm(tmp, { force: true });
    }
}
