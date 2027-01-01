/**
 * A host's own cache of `hf-file` models (the Bonsai GGUFs): plain files under one directory,
 * the `HfModelStore` the `bfi` engine adapters read. The ONE file store for the editor's
 * extension host (and its worker) and the agent runtime.
 *
 * Each file streams to its OWN part file (`<file>.part-<pid>-<nonce>`, `partFile.ts`), is
 * verified while it streams and is renamed over the target only once every byte arrived and
 * matched (`filePartTransfer.ts`), so a cancelled, failed or unverified download leaves nothing a
 * probe would read as ready. Two downloads of one model in this process share one transfer
 * (`sharedTransfer.ts`); two processes (each with its own part file) write separately, and each
 * renames only verified bytes.
 *
 * The directory is the machine store (`defaultModelStoreDir`, shared with `bfi ls` and
 * `bfi serve`). Besides the catalog's `hf-file` rows it serves the tenant's own models (a
 * `tenant` source, `FileModelStoreOptions`): each artifact file lands under
 * `tenant/<artifactId>/`, fetched through the host's authenticated API client and verified
 * against its manifest digest (`tenantDownload.ts`); the model is ready only once its
 * `manifest.json` — written last — is there.
 *
 * Node only (fs).
 */
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { ArtifactFile, ArtifactManifest, ExpectedArtifactDigest } from '@builderforce/model-artifact';
import { localCatalogModel, tenantFilePath, type LocalCatalogModel } from '@seanhogg/builderforce-local-inference';
import { hfResolveUrl, hubFileOf, type HfModelStore, type HfOpenedModel, type HubLfsLookup } from '@seanhogg/builderforce-local-inference/model-store';
import { withTenantAdapters } from './adapterOpen.js';
import { transferPart, type FilePart } from './filePartTransfer.js';
import { fileStamp, openModelFile, sizeOf } from './openModelFile.js';
import { createFileDigests, openAsPinned, pinOf } from './pinnedFile.js';
import { partsOf, reportStoreProblem, type ListedPartFolders } from './partFile.js';
import { createSharedTransfers } from './sharedTransfer.js';
import { createSidecarReads } from './sidecarReads.js';
import { downloadTenantArtifact, type TenantDownloadDeps } from './tenantDownload.js';
import { checkTenantPaths, tenantDir, TenantPathError } from './tenantPaths.js';
import { readOneInstall, tenantFilesReady, type ReadyReads } from './tenantReady.js';
import type { StagedFile } from './tenantStaging.js';

export { fileStamp } from './openModelFile.js';

export type FileFetch = (input: string, init: RequestInit) => Promise<Response>;

/** One immutable read of the tenant's listing: its rows and their §2 manifests, which never change once built. */
export interface TenantCatalogSnapshot {
    readonly rows: readonly LocalCatalogModel[];
    /** As {@link FileModelStoreOptions.manifestOf}, over this listing only. */
    manifestOf(artifactId: string): ArtifactManifest | undefined;
}

export interface FileModelStore extends HfModelStore {
    /**
     * Whether the model's files are here. With `snapshot`, the ref, an adapter's base and the
     * expected manifests are looked up in that listing instead of the store's own `rows` /
     * `manifestOf`, so a host can check a listing it has not published yet.
     */
    status(ref: string, snapshot?: TenantCatalogSnapshot): ReturnType<HfModelStore['status']>;
    /** Whether any of `refs` is cached; the editor attaches its worker only then. */
    anyReady(refs: readonly string[]): Promise<boolean>;
    /** The weights file the engine opens for `ref` (an adapter's is its base's), once the model is ready; `snapshot` as in
     *  {@link status}. A store without files on this machine has none to name. */
    fileOf?(ref: string, snapshot?: TenantCatalogSnapshot): Promise<string | undefined>;
    /**
     * A tenant LoRA adapter's OWN folder — its weights file's folder, the `adapter_config.json`
     * beside it — for `BfiEngine.fit`'s `loraAdapter.dir`; undefined for any other row or while
     * the adapter's files are absent. `snapshot` as in {@link status}.
     */
    adapterDirOf?(ref: string, snapshot?: TenantCatalogSnapshot): Promise<string | undefined>;
}

/** What a store needs beyond the static catalog to serve the tenant's own models. */
export interface FileModelStoreOptions {
    /** The tenant's rows (`tenantCatalogRows` over the artifact listing), read per call. A changed list is a NEW array. */
    rows?: () => readonly LocalCatalogModel[];
    /**
     * The host's AUTHENTICATED API client for a `tenant` row's files: called with the
     * API-relative path (`tenantFilePath`). Absent ⇒ a tenant download fails with
     * `tenant_fetch_unavailable` (a signed-out host has no tenant models to fetch).
     */
    tenantFetch?: FileFetch;
    /**
     * A tenant artifact's §2 manifest, as the API's artifact read returns it (the listing the
     * rows came from carries it). Every file is verified against it and it is written as the
     * artifact's `manifest.json` once all of them are. Absent ⇒ a tenant download is refused
     * (`tenant_manifest_unavailable`): an unverifiable artifact never lands.
     */
    manifestOf?: (artifactId: string) => ArtifactManifest | undefined;
    /** Receives each tenant download's `own_model.download` span (verified or failed). */
    postSpan?: TenantDownloadDeps['postSpan'];
    /** The workspace in use now: each download's span is posted with the one it started in. */
    workspace?: TenantDownloadDeps['workspace'];
    /** The download span's `host`; default `node`. */
    spanHost?: string;
    /** The hub API's LFS digests (`createHubLfsLookup`), an `hf-file` download's first digest source. */
    hubDigests?: HubLfsLookup;
}

/** A downloadable model's plan: its files, the FIRST being the one the engine opens. */
interface FilePlan {
    row: LocalCatalogModel;
    parts: FilePart[];
}

/**
 * The cached model's file as `<path>@<save time>` (the stamp a new download changes), or
 * undefined when `ref` is not an `hf-file` row or its file is not in `dir`.
 */
export function modelFileStamp(dir: string, ref: string): string | undefined {
    const row = localCatalogModel(ref);
    if (!row || row.source.kind !== 'hf-file') return undefined;
    return fileStamp(path.join(dir, row.source.file));
}

/**
 * `store` with ONE model's bytes read from `file` instead of the store's own directory: a
 * user-supplied GGUF becomes the model file the host loads. Downloads and removal still go to
 * `store` (they never touch the user's file). A model whose row pins its file is opened from no other
 * (`pinnedFile.ts`); `storeDir` is where that check is remembered between starts.
 */
export function withModelFileOverride(store: FileModelStore, file: string, storeDir?: string): FileModelStore {
    const digests = createFileDigests(storeDir);
    return {
        ...store,
        async status() {
            return (await sizeOf(file)) > 0 ? 'ready' : 'absent';
        },
        async anyReady() {
            return (await sizeOf(file)) > 0;
        },
        async fileOf() {
            return (await sizeOf(file)) > 0 ? file : undefined;
        },
        open: (ref) => openAsPinned(localCatalogModel(ref), file, digests, () => openModelFile(ref, file), true),
    };
}

/** `rows` looked up by ref: indexed once per list, so a refresh of every model is one pass. `onList` hears each new list. */
function rowsByRef(rows: () => readonly LocalCatalogModel[], onList: (rows: readonly LocalCatalogModel[]) => void): (ref: string) => LocalCatalogModel | undefined {
    let list: readonly LocalCatalogModel[] | undefined;
    let byRef: ReadonlyMap<string, LocalCatalogModel> = new Map();
    return (ref) => {
        const now = rows();
        if (now !== list) {
            const index = new Map<string, LocalCatalogModel>();
            for (const row of now) if (!index.has(row.ref)) index.set(row.ref, row);
            byRef = index;
            list = now;
            onList(now);
        }
        return byRef.get(ref);
    };
}

export function createFileModelStore(
    dir: string,
    fetchImpl: FileFetch = (input, init) => fetch(input, init),
    options: FileModelStoreOptions = {},
): FileModelStore {
    const digests = createFileDigests(dir);
    /** The sidecars the status reads already checked, held only for the artifacts still listed. */
    const sidecars: ReadyReads = createSidecarReads();
    const tenantRow = rowsByRef(options.rows ?? (() => []), (rows) =>
        sidecars.keepOnly(rows.flatMap(({ source }) => (source.kind === 'tenant' ? [source.artifactId] : []))),
    );
    const rowOf = (ref: string): LocalCatalogModel | undefined => localCatalogModel(ref) ?? (options.rows ? tenantRow(ref) : undefined);

    /** The source switch: every downloadable kind becomes the same list of file parts. */
    const planOfRow = (row: LocalCatalogModel): FilePlan => {
        if (row.source.kind === 'hf-file') {
            const { repo, file, pin } = row.source;
            return {
                row,
                parts: [{
                    target: path.join(dir, file),
                    fallbackBytes: row.bytes,
                    hubFile: hubFileOf(row.source),
                    fetch: (signal) => fetchImpl(hfResolveUrl(repo, file, pin?.revision), { credentials: 'omit', ...(signal ? { signal } : {}) }),
                }],
            };
        }
        if (row.source.kind === 'tenant') {
            const { artifactId, files } = row.source;
            const base = tenantDir(dir, artifactId);
            return {
                row,
                parts: files.map((file) => ({
                    target: path.join(base, ...file.split('/')),
                    fallbackBytes: 0,
                    check: () => checkTenantPaths(dir, artifactId, [file]),
                    fetch: async (signal) => {
                        if (!options.tenantFetch) throw new Error(`tenant_fetch_unavailable: ${row.ref}`);
                        return options.tenantFetch(tenantFilePath(artifactId, file), signal ? { signal } : {});
                    },
                })),
            };
        }
        throw new Error(`unknown_model: ${row.ref}`);
    };
    const planOf = (ref: string, lookup = rowOf): FilePlan => {
        const row = lookup(ref);
        if (!row) throw new Error(`unknown_model: ${ref}`);
        return planOfRow(row);
    };
    const ready = async (plan: FilePlan, manifestOf = options.manifestOf): Promise<boolean> => {
        const { source } = plan.row;
        if (source.kind === 'tenant') return tenantFilesReady(dir, source.artifactId, source.files, manifestOf?.(source.artifactId), sidecars);
        return (await sizeOf(plan.parts[0]!.target)) > 0;
    };

    /**
     * `ready` for a status read: a tenant folder that is unsafe to follow makes only ITS model
     * unavailable, so one bad folder never fails a refresh of the rest. Reported once per refresh —
     * the status reads in flight together, an adapter's read of its base among them. Any other
     * failure is thrown. Opening, downloading and removing the model still refuse.
     */
    let reading = 0;
    const reported = new Set<string>();
    const readyOrUnsafe = async (plan: FilePlan, manifestOf?: FileModelStoreOptions['manifestOf']): Promise<boolean> => {
        reading++;
        try {
            return await ready(plan, manifestOf);
        } catch (e) {
            if (!(e instanceof TenantPathError)) throw e;
            const { ref } = plan.row;
            if (!reported.has(ref)) reportStoreProblem(`[bfi] tenant model ${ref}: ${e.message}; unavailable`);
            reported.add(ref);
            return false;
        } finally {
            if (--reading === 0) reported.clear();
        }
    };

    /** Every file of a row, each verified (`entries`: a tenant file's manifest entries, in the row's order). */
    const transfer = async (
        row: LocalCatalogModel,
        parts: readonly FilePart[],
        onProgress: ((fraction: number) => void) | undefined,
        signal: AbortSignal | undefined,
        entries?: readonly ArtifactFile[],
        resolved?: ExpectedArtifactDigest[],
        staged?: readonly StagedFile[],
    ): Promise<void> => {
        const listed: ListedPartFolders = new Map();
        const digests = (i: number) => ({ hubDigests: options.hubDigests, entry: entries?.[i], resolved, listed, staged: staged?.[i] });
        if (parts.length === 1) {
            // One file: the fraction is that file's own, as the catalog's rows always reported it.
            await transferPart(parts[0]!, (loaded, total) => onProgress?.(total > 0 ? Math.min(1, loaded / total) : 0), signal, digests(0));
            return;
        }
        // Several files (a tenant bundle): the fraction is over the row's total bytes.
        const overall = Math.max(1, row.bytes);
        let done = 0;
        for (const [i, part] of parts.entries()) {
            done += await transferPart(part, (loaded) => onProgress?.(Math.min(1, (done + loaded) / overall)), signal, digests(i));
        }
    };

    const tenantDownloads = {
        dir,
        spanHost: options.spanHost ?? 'node',
        ...(options.manifestOf ? { manifestOf: options.manifestOf } : {}),
        ...(options.postSpan ? { postSpan: options.postSpan } : {}),
        ...(options.workspace ? { workspace: options.workspace } : {}),
    };

    /** A catalog file as it is; a tenant artifact verified against its manifest, which is written last. */
    const transferAndRecord = async (ref: string, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<void> => {
        const { row, parts } = planOf(ref);
        if (row.source.kind !== 'tenant') {
            const pin = pinOf(row);
            if (pin && await digests.matches(parts[0]!.target, pin)) {
                signal.throwIfAborted();
                onProgress(1);
                return;
            }
            await transfer(row, parts, onProgress, signal);
            return;
        }
        await downloadTenantArtifact(row, tenantDownloads, (entries, resolved, staged) => transfer(row, parts, onProgress, signal, entries, resolved, staged));
    };

    /** The row's first file, once the whole model is ready; a tenant artifact's from the installation that was checked. */
    const openPlan = async (plan: FilePlan): Promise<HfOpenedModel> => {
        const { ref, source } = plan.row;
        const file = plan.parts[0]!.target;
        if (source.kind !== 'tenant') return openAsPinned(plan.row, file, digests, () => openModelFile(ref, file));
        const openReady = async (): Promise<HfOpenedModel> => {
            if (!(await ready(plan))) throw new Error(`model_not_downloaded: ${ref}`);
            return openModelFile(ref, file);
        };
        return readOneInstall(dir, source.artifactId, ref, openReady, (opened) => opened.stream.cancel());
    };

    /**
     * Whether a model is here, and its file, over one listing (default: the store's own).
     * Ready only when EVERY file of the model is on disk — and, for a tenant artifact, its
     * manifest, written only once every file was verified. A folder of files without one (a
     * download cut short, or one fetched before manifests) is absent: its download keeps
     * the files that verify in place and fetches the rest. So is a folder unsafe to follow.
     */
    const readsOf = (lookup?: typeof rowOf, manifestOf?: FileModelStoreOptions['manifestOf']): Pick<FileModelStore, 'status' | 'fileOf'> => {
        const fileOf = async (ref: string): Promise<string | undefined> => {
            const plan = planOf(ref, lookup);
            return (await readyOrUnsafe(plan, manifestOf)) ? plan.parts[0]!.target : undefined;
        };
        return { fileOf, status: async (ref) => ((await fileOf(ref)) === undefined ? 'absent' : 'ready') };
    };

    const store: Omit<FileModelStore, 'anyReady'> = {
        ...readsOf(),

        /** The model's first file; a LoRA adapter row opens over its base (`withTenantAdapters`). */
        async open(ref) {
            return openPlan(planOf(ref));
        },

        /** One transfer per model in this process: a second caller joins the one running
         *  (the picker and provisioning can both ask). Each hears the progress; one
         *  cancelling leaves the others' transfer running. */
        download: createSharedTransfers(transferAndRecord),

        async remove(ref) {
            const { row, parts } = planOf(ref);
            // A tenant model owns its whole folder (links inside it are deleted, never followed); a catalog row owns one file and its parts.
            if (row.source.kind === 'tenant') {
                await fs.rm(await checkTenantPaths(dir, row.source.artifactId, []), { recursive: true, force: true });
                return;
            }
            const file = parts[0]!.target;
            const orphans = await partsOf(file, true);
            await Promise.all([file, ...orphans].map((f) => fs.rm(f, { force: true })));
        },
    };
    // A tenant LoRA adapter row opens, reads ready and downloads over its base row (`adapterOpen.ts`).
    const adapterDeps = {
        rowOf,
        openRow: (row: LocalCatalogModel) => openPlan(planOfRow(row)),
        pathOf: async (row: LocalCatalogModel, file: string) =>
            row.source.kind === 'tenant' ? path.join(await checkTenantPaths(dir, row.source.artifactId, [file]), file) : path.join(dir, file),
        fromOneInstall: <T>(row: LocalCatalogModel, read: () => Promise<T>, release: (opened: T) => Promise<unknown>): Promise<T> =>
            row.source.kind === 'tenant' ? readOneInstall(dir, row.source.artifactId, row.ref, read, release) : read(),
    };
    const published = withTenantAdapters(store, adapterDeps);

    /** The SAME reads over a caller's listing, its rows indexed once per snapshot. The shared sidecar memory is never pruned to it. */
    const readsIn = (snapshot: TenantCatalogSnapshot): Pick<FileModelStore, 'status' | 'fileOf' | 'adapterDirOf'> => {
        const tenantRowIn = rowsByRef(() => snapshot.rows, () => undefined);
        const lookup = (ref: string) => localCatalogModel(ref) ?? tenantRowIn(ref);
        const reads = readsOf(lookup, (artifactId) => snapshot.manifestOf(artifactId));
        return withTenantAdapters({ ...store, ...reads }, { ...adapterDeps, rowOf: lookup });
    };
    const snapshotReads = new WeakMap<TenantCatalogSnapshot, Pick<FileModelStore, 'status' | 'fileOf' | 'adapterDirOf'>>();
    const readsFor = (snapshot: TenantCatalogSnapshot | undefined): Pick<FileModelStore, 'status' | 'fileOf' | 'adapterDirOf'> => {
        if (!snapshot) return published;
        let reads = snapshotReads.get(snapshot);
        if (!reads) snapshotReads.set(snapshot, (reads = readsIn(snapshot)));
        return reads;
    };
    return {
        ...published,
        status: async (ref, snapshot) => readsFor(snapshot).status(ref),
        fileOf: async (ref, snapshot) => readsFor(snapshot).fileOf?.(ref),
        adapterDirOf: async (ref, snapshot) => readsFor(snapshot).adapterDirOf?.(ref),
    };
}
