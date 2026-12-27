/**
 * ONE file of a model into the machine store (`modelFiles.ts`): fetched to its OWN part file
 * (`partFile.ts`), counted, verified against its digest WHILE it streams, and renamed over the
 * target only once every byte arrived and matched.
 *
 * The digest source is the ONE switch (`downloadDigestSourceOf`): an artifact file against its
 * manifest entry, a Hugging Face file against the hub's LFS sha256 (else its size). The verified
 * part is ALWAYS renamed over the target — rename is atomic and only verified bytes are ever
 * renamed — so a stale or corrupt file of the same size already there never wins over the bytes
 * just verified. An artifact file already on disk that verifies in place is kept without a fetch;
 * any other lands in the artifact's staging (`PartDigestSource.staged`), swapped in with the rest.
 *
 * Node only (fs, streams).
 */
import { createWriteStream, promises as fs } from 'node:fs';
import * as path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { cancelBodyThenThrow, createArtifactDigestVerifier, expectedArtifactDigest, expectedDownloadDigest, type ArtifactFile, type ExpectedArtifactDigest } from '@builderforce/model-artifact';
import { downloadDigestSourceOf, type HubFile, type HubLfsLookup } from '@seanhogg/builderforce-local-inference/model-store';
import { fileMatches, nodeSha256, verifiedInPlace } from './fileDigest.js';
import { partFileOf, renameOverTarget, sweepOrphanParts, type ListedPartFolders, type RenameRetry } from './partFile.js';
import type { StagedFile } from './tenantStaging.js';

/** One file a model is made of: where it lands and how its bytes are fetched. */
export interface FilePart {
    /** Absolute path in the store. */
    target: string;
    fetch(signal: AbortSignal | undefined): Promise<Response>;
    /** The bytes to expect when the response states no length (0 = no check). */
    fallbackBytes: number;
    /** A Hugging Face file: verified against its pinned sha256, else the hub's LFS sha256 (`expectedHubFileDigest`). */
    hubFile?: HubFile;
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
    /** Land the file here, not over `target`: what is at `target` may be another version in use (`tenantStaging.ts`). */
    staged?: StagedFile;
}

/**
 * The verified copy of an artifact file already here, if any: the one at its target, else the one an
 * earlier download staged. With a staging, a target that does not verify is left alone: it may
 * belong to the installation this download replaces.
 */
async function keptCopy(file: string, { entry, staged }: PartDigestSource): Promise<ExpectedArtifactDigest | undefined> {
    if (!entry) return undefined;
    if (!staged) return verifiedInPlace(file, entry);
    const expected = expectedArtifactDigest(entry);
    if ((await fileMatches(file, expected)) === 'match') return expected;
    await staged.check();
    const resumed = await verifiedInPlace(staged.path, entry);
    if (resumed) staged.landed();
    return resumed;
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
    const { staged } = digests;
    // A file landing in a staging still has its target checked: a path unsafe to write is refused before its fetch.
    const file = staged?.path ?? part.target;
    const check = async (): Promise<void> => {
        await part.check?.();
        await staged?.check();
    };
    await part.check?.();
    await fs.mkdir(path.dirname(part.target), { recursive: true });
    await sweepOrphanParts(part.target, digests.listed ? { listed: digests.listed } : {});
    const kept = await keptCopy(part.target, digests);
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
    if (staged) await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = partFileOf(file);
    try {
        // `flush`: on the disk before the rename, so a power cut never leaves a "ready" name over bytes that were only in memory.
        await pipeline(Readable.fromWeb(res.body as unknown as NodeReadableStream), counter, createWriteStream(tmp, { flags: 'wx', flush: true }), signal ? { signal } : {});
        if (total > 0 && loaded !== total) throw new Error(`download_incomplete: ${loaded} of ${total} bytes`);
        // A mismatch throws here: the finally below deletes the part file, nothing is renamed.
        await verifier?.finish();
        await check();
        // ALWAYS over the target (or the staged place): whatever was there (another process's copy,
        // a stale or corrupt file) is replaced by the bytes just verified, atomically. A target
        // held open (Windows EPERM/EBUSY/EACCES — an engine serving it) that verifies against the
        // same `expected` stands; one that does not is the refusal.
        await renameOverTarget(tmp, file, expected ? async () => (await fileMatches(file, expected)) === 'match' : undefined, retry);
        staged?.landed();
        return loaded;
    } finally {
        await fs.rm(tmp, { force: true });
    }
}
