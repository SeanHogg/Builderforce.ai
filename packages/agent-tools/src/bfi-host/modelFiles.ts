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
 * Node only (fs, streams).
 */
import { createReadStream, promises as fs, statSync } from 'node:fs';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import type { ArtifactFile, ArtifactManifest, ExpectedArtifactDigest, OwnModelSpan } from '@builderforce/model-artifact';
import { localCatalogModel, tenantFilePath, type LocalCatalogModel } from '@seanhogg/builderforce-local-inference';
import { hfResolveUrl, type HfModelStore, type HubLfsLookup } from '@seanhogg/builderforce-local-inference/model-store';
import { withTenantAdapters } from './adapterOpen.js';
import { transferPart, type FilePart } from './filePartTransfer.js';
import { partsOf } from './partFile.js';
import { createSharedTransfers } from './sharedTransfer.js';
import { downloadTenantArtifact, READ_CHUNK_BYTES } from './tenantDownload.js';
import { tenantDir, tenantManifestMissing } from './tenantSidecar.js';

export type FileFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface FileModelStore extends HfModelStore {
    /** Whether any of `refs` is cached; the editor attaches its worker only then. */
    anyReady(refs: readonly string[]): Promise<boolean>;
}

/** What a store needs beyond the static catalog to serve the tenant's own models. */
export interface FileModelStoreOptions {
    /** The tenant's rows (`tenantCatalogRows` over the artifact listing), read per call. */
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
    postSpan?: (span: OwnModelSpan) => void;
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

async function sizeOf(file: string): Promise<number> {
    try {
        const stat = await fs.stat(file);
        return stat.isFile() ? stat.size : 0;
    } catch {
        return 0;
    }
}

/** 4 MiB reads: one bridge round trip per chunk when the webview pulls them. */
async function openModelFile(ref: string, file: string): Promise<{ stream: ReadableStream<Uint8Array>; bytes: number }> {
    const bytes = await sizeOf(file);
    if (bytes === 0) throw new Error(`model_not_downloaded: ${ref}`);
    const stream = Readable.toWeb(createReadStream(file, { highWaterMark: READ_CHUNK_BYTES })) as unknown as ReadableStream<Uint8Array>;
    return { stream, bytes };
}

/** The stamp of one model file, `<path>@<save time>`; undefined when it is not a file. */
export function fileStamp(file: string): string | undefined {
    try {
        const stat = statSync(file);
        return stat.isFile() ? `${file}@${Math.floor(stat.mtimeMs)}` : undefined;
    } catch {
        return undefined;
    }
}

/**
 * `store` with ONE model's bytes read from `file` instead of the store's own directory: a
 * user-supplied GGUF becomes the model file the host loads. Downloads and removal still go to
 * `store` (they never touch the user's file).
 */
export function withModelFileOverride(store: FileModelStore, file: string): FileModelStore {
    return {
        ...store,
        async status() {
            return (await sizeOf(file)) > 0 ? 'ready' : 'absent';
        },
        async anyReady() {
            return (await sizeOf(file)) > 0;
        },
        open: (ref) => openModelFile(ref, file),
    };
}

export function createFileModelStore(
    dir: string,
    fetchImpl: FileFetch = (input, init) => fetch(input, init),
    options: FileModelStoreOptions = {},
): FileModelStore {
    const rowOf = (ref: string): LocalCatalogModel | undefined => localCatalogModel(ref) ?? options.rows?.().find((row) => row.ref === ref);

    /** The source switch: every downloadable kind becomes the same list of file parts. */
    const planOf = (ref: string): FilePlan => {
        const row = rowOf(ref);
        if (row?.source.kind === 'hf-file') {
            const { repo, file } = row.source;
            return {
                row,
                parts: [{
                    target: path.join(dir, file),
                    fallbackBytes: row.bytes,
                    hubFile: { repo, path: file },
                    fetch: (signal) => fetchImpl(hfResolveUrl(repo, file), { credentials: 'omit', ...(signal ? { signal } : {}) }),
                }],
            };
        }
        if (row?.source.kind === 'tenant') {
            const { artifactId, files } = row.source;
            const base = tenantDir(dir, artifactId);
            return {
                row,
                parts: files.map((file) => ({
                    target: path.join(base, ...file.split('/')),
                    fallbackBytes: 0,
                    fetch: async (signal) => {
                        if (!options.tenantFetch) throw new Error(`tenant_fetch_unavailable: ${ref}`);
                        return options.tenantFetch(tenantFilePath(artifactId, file), signal ? { signal } : {});
                    },
                })),
            };
        }
        throw new Error(`unknown_model: ${ref}`);
    };
    const fileOf = (ref: string): string => planOf(ref).parts[0]!.target;

    /** Every file of a row, each verified (`entries`: a tenant file's manifest entries, in the row's order). */
    const transfer = async (
        row: LocalCatalogModel,
        parts: readonly FilePart[],
        onProgress: ((fraction: number) => void) | undefined,
        signal: AbortSignal | undefined,
        entries?: readonly ArtifactFile[],
        resolved?: ExpectedArtifactDigest[],
    ): Promise<void> => {
        const digests = (i: number) => ({ hubDigests: options.hubDigests, entry: entries?.[i], resolved });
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
    };

    /** A catalog file as it is; a tenant artifact verified against its manifest, which is written last. */
    const transferAndRecord = async (ref: string, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<void> => {
        const { row, parts } = planOf(ref);
        if (row.source.kind !== 'tenant') return transfer(row, parts, onProgress, signal);
        await downloadTenantArtifact(row, tenantDownloads, (entries, resolved) => transfer(row, parts, onProgress, signal, entries, resolved));
    };

    const store: FileModelStore = {
        /** Ready only when EVERY file of the model is on disk — and, for a tenant artifact, its
         *  manifest, written only once every file was verified. A folder of files without one (a
         *  download cut short, or one fetched before manifests) is absent: its download keeps
         *  the files that verify in place and fetches the rest. */
        async status(ref) {
            const { row, parts } = planOf(ref);
            const sizes = await Promise.all(parts.map((part) => sizeOf(part.target)));
            if (!sizes.every((bytes) => bytes > 0)) return 'absent';
            if (row.source.kind === 'tenant' && (await tenantManifestMissing(dir, row.source.artifactId))) return 'absent';
            return 'ready';
        },

        async anyReady(refs) {
            const states = await Promise.all(refs.map((ref) => store.status(ref)));
            return states.includes('ready');
        },

        /** The model's first file; a LoRA adapter row opens over its base (`withTenantAdapters`). */
        open: (ref) => openModelFile(ref, fileOf(ref)),

        /** One transfer per model in this process: a second caller joins the one running
         *  (the picker and provisioning can both ask). Each hears the progress; one
         *  cancelling leaves the others' transfer running. */
        download: createSharedTransfers(transferAndRecord),

        async remove(ref) {
            const { row, parts } = planOf(ref);
            // A tenant model owns its whole folder; a catalog row owns one file and its parts.
            if (row.source.kind === 'tenant') {
                await fs.rm(tenantDir(dir, row.source.artifactId), { recursive: true, force: true });
                return;
            }
            const file = parts[0]!.target;
            const orphans = await partsOf(file, true);
            await Promise.all([file, ...orphans].map((f) => fs.rm(f, { force: true })));
        },
    };
    // A tenant LoRA adapter row opens, reads ready and downloads over its base row (`adapterOpen.ts`).
    return withTenantAdapters(store, {
        rowOf,
        pathOf: (row, file) => (row.source.kind === 'tenant' ? path.join(tenantDir(dir, row.source.artifactId), ...file.split('/')) : path.join(dir, file)),
    });
}
