/**
 * A stored file against the digest it must have: read back in chunks, never whole. The ONE check
 * of a file already on disk, for a download that keeps it (`filePartTransfer.ts`) and a
 * replacement that is swapped in (`tenantStaging.ts`).
 *
 * Node only (fs, crypto).
 */
import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import { Readable } from 'node:stream';
import { ArtifactDigestError, expectedArtifactDigest, verifyArtifactStream, type ArtifactFile, type ExpectedArtifactDigest, type HashFactory } from '@builderforce/model-artifact';
import { isMissing } from './partFile.js';

/** Node's native incremental sha256 (it satisfies `IncrementalHash` as it is). */
export const nodeSha256: HashFactory = () => createHash('sha256');

/** 4 MiB reads of a stored file (one bridge round trip per chunk when a webview pulls them). */
export const READ_CHUNK_BYTES = 4 * 1024 * 1024;

/** The sha256 of `file`, in hex. */
export async function sha256OfFile(file: string): Promise<string> {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file, { highWaterMark: READ_CHUNK_BYTES })) hash.update(chunk as Buffer);
    return hash.digest('hex');
}

/**
 * Whether `file` already on disk IS the manifest entry's file: the right size and, read back in
 * chunks, the right digest under the entry's own algorithm (`fileDigestAlg`: absent = `sha256`,
 * the §2 contract). A copy that does not match is deleted.
 */
export async function verifiedInPlace(file: string, entry: ArtifactFile): Promise<ExpectedArtifactDigest | undefined> {
    const expected = expectedArtifactDigest(entry);
    const verdict = await fileMatches(file, expected);
    if (verdict === 'mismatch') await fs.rm(file, { force: true });
    return verdict === 'match' ? expected : undefined;
}

/**
 * Whether `file` on disk is the file `expected` describes — its size, then its digest read back
 * in chunks — WITHOUT touching it: `absent` (no file, or not the right size), `mismatch` (the
 * right size, the wrong bytes) or `match`. A read failure other than a missing file is thrown.
 */
export async function fileMatches(file: string, expected: ExpectedArtifactDigest): Promise<'absent' | 'mismatch' | 'match'> {
    try {
        const stat = await fs.stat(file);
        if (!stat.isFile() || stat.size !== expected.bytes) return 'absent';
    } catch (e) {
        if (isMissing(e)) return 'absent';
        throw e;
    }
    const stream = Readable.toWeb(createReadStream(file, { highWaterMark: READ_CHUNK_BYTES })) as unknown as ReadableStream<Uint8Array>;
    try {
        await verifyArtifactStream(stream, expected, nodeSha256);
        return 'match';
    } catch (e) {
        if (!(e instanceof ArtifactDigestError)) throw e;
        return 'mismatch';
    }
}
