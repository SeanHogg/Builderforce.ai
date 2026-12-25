/**
 * A TENANT artifact's download into the machine store (`modelFiles.ts`), against its §2
 * manifest: every file is verified against the manifest's digest (`@builderforce/model-artifact`
 * `digestStream.ts`) — while it streams, or read back in chunks when a copy is already on disk —
 * and the manifest is written LAST (`writeTenantManifest`), so its presence means the artifact
 * is complete and verified. Each download records its `own_model.download` span on the
 * artifact's journey trace, `outcome` verified or failed.
 *
 * Node only (fs, crypto).
 */
import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import { Readable } from 'node:stream';
import {
    ArtifactDigestError,
    digestAlgSummary,
    downloadTraceOf,
    expectedArtifactDigest,
    verifyArtifactStream,
    withDownloadSpan,
    type ArtifactFile,
    type ArtifactManifest,
    type ExpectedArtifactDigest,
    type HashFactory,
    type OwnModelSpan,
} from '@builderforce/model-artifact';
import { tenantRowTraceId, type LocalCatalogModel } from '@seanhogg/builderforce-local-inference';
import { isMissing } from './partFile.js';
import { checkTenantPaths } from './tenantPaths.js';
import { tenantManifestProblem, writeTenantManifest } from './tenantSidecar.js';

/** Node's native incremental sha256 (it satisfies `IncrementalHash` as it is). */
export const nodeSha256: HashFactory = () => createHash('sha256');

/** 4 MiB reads of a stored file (one bridge round trip per chunk when a webview pulls them). */
export const READ_CHUNK_BYTES = 4 * 1024 * 1024;

export interface TenantDownloadDeps {
    /** The machine store directory. */
    dir: string;
    /** The artifact's §2 manifest as the API's artifact read returns it; none ⇒ the download is refused. */
    manifestOf?: (artifactId: string) => ArtifactManifest | undefined;
    /** Receives the download's `own_model.download` span. */
    postSpan?: (span: OwnModelSpan) => void;
    /** The span's `host` (`vsix`, `agent-runtime`, ...). */
    spanHost: string;
    /** Milliseconds; default `Date.now`. */
    clock?: () => number;
}

/** Moves the files: called with the manifest entry of each of the row's files, in the row's order;
 *  pushes each file's resolved digest onto `resolved` as soon as it is known. */
export type TenantFileTransfer = (entries: readonly ArtifactFile[], resolved: ExpectedArtifactDigest[]) => Promise<void>;

interface DownloadPlan {
    manifest: ArtifactManifest;
    entries: ArtifactFile[];
}

/**
 * The manifest a tenant row downloads against, checked against the row in BOTH directions —
 * every row file is in the manifest, and every manifest file is in the row (the sidecar written
 * last claims exactly the files that were downloaded and verified); else a coded refusal.
 */
function planOf(row: LocalCatalogModel, manifest: ArtifactManifest | undefined): DownloadPlan {
    if (row.source.kind !== 'tenant') throw new Error(`unknown_model: ${row.ref}`);
    const { artifactId, files } = row.source;
    if (!manifest) throw new Error(`tenant_manifest_unavailable: ${row.ref}`);
    const problem = tenantManifestProblem(artifactId, manifest);
    if (problem) throw new Error(`tenant_manifest_invalid: ${row.ref}: ${problem}`);
    const byPath = new Map(manifest.files.map((f) => [f.path, f]));
    const rowFiles = new Set(files);
    if (byPath.size !== manifest.files.length || rowFiles.size !== files.length) {
        throw new Error(`tenant_manifest_invalid: duplicate file in ${row.ref}`);
    }
    const entries = files.map((file) => byPath.get(file));
    const unlisted = files.find((_, i) => !entries[i]);
    if (unlisted !== undefined) throw new Error(`tenant_manifest_invalid: ${row.ref}: ${unlisted} is not in the manifest`);
    const extra = manifest.files.find((f) => !rowFiles.has(f.path));
    if (extra) throw new Error(`tenant_manifest_invalid: ${extra.path} is not in the row`);
    return { manifest, entries: entries as ArtifactFile[] };
}

/**
 * The download's journey trace: the manifest's own (the artifact's journey, as the API recorded
 * it), else the row's, minting one only when neither carries a trace id.
 */
function downloadTraceId(row: LocalCatalogModel, manifest: ArtifactManifest | undefined): string {
    // The row's own trace, else a fresh one (`tenantRowTraceId`); the manifest's still wins (`downloadTraceOf`, the one rule).
    const rowTrace = tenantRowTraceId(row);
    return downloadTraceOf(manifest, rowTrace) ?? rowTrace;
}

/** Download a tenant row's files through `transfer`, then write its manifest; the span either way (a refusal included). */
export async function downloadTenantArtifact(row: LocalCatalogModel, deps: TenantDownloadDeps, transfer: TenantFileTransfer): Promise<void> {
    const resolved: ExpectedArtifactDigest[] = [];
    let entries: readonly ArtifactFile[] = [];
    // The manifest is resolved FIRST, so the span lands on its journey's trace.
    const manifest = row.source.kind === 'tenant' ? deps.manifestOf?.(row.source.artifactId) : undefined;
    const sink = deps.postSpan ? { traceId: downloadTraceId(row, manifest), post: deps.postSpan, clock: deps.clock } : undefined;
    const metrics = () => ({
        host: deps.spanHost,
        files: entries.length,
        bytes: entries.reduce((sum, f) => sum + f.bytes, 0),
        digestAlg: digestAlgSummary(resolved),
    });
    await withDownloadSpan(sink, metrics, async () => {
        const plan = planOf(row, manifest);
        entries = plan.entries;
        await checkTenantPaths(deps.dir, plan.manifest.id, entries.map(file => file.path));
        await transfer(entries, resolved);
        // LAST: the manifest says the artifact is complete (bfi lists it, the worker serves it).
        await writeTenantManifest(deps.dir, plan.manifest);
    }, { model: row.model });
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
