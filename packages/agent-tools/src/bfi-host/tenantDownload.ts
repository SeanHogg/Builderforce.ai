/**
 * A TENANT artifact's download into the machine store (`modelFiles.ts`), against its §2
 * manifest: every file is verified against the manifest's digest (`@builderforce/model-artifact`
 * `digestStream.ts`) — while it streams, or read back in chunks when a copy is already on disk —
 * into the artifact's staging, then all of them are swapped in and the manifest is written LAST
 * (`tenantStaging.ts`), so its presence means the artifact is complete and verified, and a failed
 * replacement leaves the installation it would have replaced. Each download records its
 * `own_model.download` span on the artifact's journey trace, `outcome` verified or failed.
 */
import {
    digestAlgSummary,
    downloadTraceOf,
    withDownloadSpan,
    type ArtifactFile,
    type ArtifactManifest,
    type ExpectedArtifactDigest,
    type OwnModelSpan,
} from '@builderforce/model-artifact';
import { tenantRowTraceId, type LocalCatalogModel } from '@seanhogg/builderforce-local-inference';
import { checkTenantPaths } from './tenantPaths.js';
import { tenantManifestProblem } from './tenantSidecar.js';
import { openTenantStaging, type StagedFile } from './tenantStaging.js';

/** The workspace a measured stage started in, which is where its span belongs; `tenantId` undefined = none was known. */
export interface SpanWorkspace {
    readonly tenantId: number | undefined;
}

export interface TenantDownloadDeps {
    /** The machine store directory. */
    dir: string;
    /** The artifact's §2 manifest as the API's artifact read returns it; none ⇒ the download is refused. */
    manifestOf?: (artifactId: string) => ArtifactManifest | undefined;
    /** Receives the download's `own_model.download` span, with what {@link workspace} answered when it started. */
    postSpan?: (span: OwnModelSpan, startedIn?: SpanWorkspace) => void;
    /** The workspace in use now, asked as the download starts: a person may switch before it ends. */
    workspace?: () => SpanWorkspace;
    /** The span's `host` (`vsix`, `agent-runtime`, ...). */
    spanHost: string;
    /** Milliseconds; default `Date.now`. */
    clock?: () => number;
}

/** Moves the files: called with the manifest entry of each of the row's files, in the row's order;
 *  pushes each file's resolved digest onto `resolved` as soon as it is known, and lands each file it
 *  could not keep in place at its `staged` entry. */
export type TenantFileTransfer = (entries: readonly ArtifactFile[], resolved: ExpectedArtifactDigest[], staged: readonly StagedFile[]) => Promise<void>;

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
    if (problem) throw new Error(`tenant_manifest_invalid: ${problem} (${row.ref})`);
    const byPath = new Map(manifest.files.map((f) => [f.path, f]));
    const rowFiles = new Set(files);
    if (rowFiles.size !== files.length) throw new Error(`tenant_manifest_invalid: duplicate file in ${row.ref}`);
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
    const { postSpan } = deps;
    const startedIn = deps.workspace?.();
    const sink = postSpan ? { traceId: downloadTraceId(row, manifest), post: (span: OwnModelSpan) => postSpan(span, startedIn), clock: deps.clock } : undefined;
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
        const staging = await openTenantStaging(deps.dir, plan.manifest, entries);
        try {
            await transfer(entries, resolved, staging.files);
            // Only now is an installation already there touched. The manifest goes in LAST: it says
            // the artifact is complete (bfi lists it, the worker serves it).
            await staging.publish();
        } finally {
            await staging.close();
        }
    }, { model: row.model });
}
