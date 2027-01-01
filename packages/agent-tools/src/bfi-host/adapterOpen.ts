/**
 * A tenant LoRA adapter row in the host's file store (`modelFiles.ts`): the adapter is loaded
 * by `bfi` OVER its base GGUF (`BfiEngine.load`'s `loraAdapter` option), so the row's open,
 * status and download all span two rows of the SAME store:
 *
 *  - `open`: the BASE row's file is the primary `stream`/`bytes`; the adapter row's first file
 *    (its safetensors weights, `adapter_model.safetensors` when listed) is `loraAdapter.chunks`,
 *    its parsed `adapter_config.json` is `loraAdapter.config` (a missing or malformed config is
 *    `adapter_config_invalid`). Refused, typed, only when the base is not downloaded
 *    (`adapter_base_missing: <base ref>`, so a UI can offer that download) or the two sides
 *    declare different architectures (`adapter_architecture_mismatch: ...`).
 *  - `status`: ready only when the adapter's files AND the base are.
 *  - `download`: the base first when it is absent, then the adapter — each through the store's
 *    own download (one transfer per file, no second downloader), progress over the combined
 *    bytes (the adapter row's `bytes` is base plus adapter).
 *
 * Every other row passes through to the store unchanged.
 *
 * `fileOf` answers the BASE's weights file for an adapter row (the file the engine opens), so a
 * caller that needs the adapter itself — `BfiEngine.fit`'s `loraAdapter.dir` — reads
 * `adapterDirOf`: the adapter's OWN folder (its weights file's folder, the `adapter_config.json`
 * beside it; nested PEFT bundles included), undefined while the adapter's files are absent.
 */
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import {
    tenantAdapterArchitectureRefusal,
    tenantAdapterSourceOf,
    TENANT_ADAPTER_BASE_MISSING,
    TENANT_ADAPTER_CONFIG_FILE,
    type LocalCatalogModel,
} from '@seanhogg/builderforce-local-inference';
import type { HfOpenedModel } from '@seanhogg/builderforce-local-inference/model-store';
import { anyModelReady } from './anyReady.js';
import type { FileModelStore } from './modelFiles.js';
import { messageOf } from './partFile.js';

export interface TenantAdapterStoreDeps {
    /** The row a ref names (the static catalog, then the tenant rows). */
    rowOf(ref: string): LocalCatalogModel | undefined;
    /** The store's own open of a row already looked up: opening an adapter looks its two rows up ONCE. */
    openRow(row: LocalCatalogModel): Promise<HfOpenedModel>;
    /** The absolute store path of one artifact-relative file of a tenant row. */
    pathOf(row: LocalCatalogModel, file: string): Promise<string>;
    /** What `read` opened from a tenant row, all of it from one installation (`readOneInstall`); else `release` and refuse. */
    fromOneInstall<T>(row: LocalCatalogModel, read: () => Promise<T>, release: (opened: T) => Promise<unknown>): Promise<T>;
}

/** An adapter row with the base it loads over; `baseRow` is absent when this store does not know the base. */
interface AdapterRows {
    row: LocalCatalogModel;
    baseRef: string;
    baseRow: LocalCatalogModel | undefined;
}

/** The parsed `adapter_config.json`: a JSON object, or a typed `adapter_config_invalid`. */
async function readAdapterConfig(ref: string, file: string): Promise<Record<string, unknown>> {
    let parsed: unknown;
    try {
        parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (e) {
        throw new Error(`adapter_config_invalid: ${ref}: ${messageOf(e)}`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`adapter_config_invalid: ${ref}: not a JSON object`);
    return parsed as Record<string, unknown>;
}

/** `store` with tenant adapter rows opened, checked and downloaded over their base, and the one `anyReady` over both kinds. */
export function withTenantAdapters(store: Omit<FileModelStore, 'anyReady'>, deps: TenantAdapterStoreDeps): FileModelStore {
    /** The adapter row a ref names with its base, or undefined for any other row. */
    const adapterOf = (ref: string): AdapterRows | undefined => {
        const row = deps.rowOf(ref);
        const baseRef = row && tenantAdapterSourceOf(row)?.baseRef;
        return row && baseRef !== undefined ? { row, baseRef, baseRow: deps.rowOf(baseRef) } : undefined;
    };
    /** Whether the base is a row this store knows AND is downloaded. */
    const baseReady = async ({ baseRef, baseRow }: AdapterRows): Promise<boolean> => baseRow !== undefined && (await store.status(baseRef)) === 'ready';

    const status: FileModelStore['status'] = async (ref) => {
        const adapter = adapterOf(ref);
        if (!adapter) return store.status(ref);
        const [own, base] = await Promise.all([store.status(ref), baseReady(adapter)]);
        return own === 'ready' && base ? 'ready' : 'absent';
    };

    /** The engine opens the base's file for an adapter. */
    const fileOf = async (ref: string): Promise<string | undefined> => {
        const adapter = adapterOf(ref);
        if (!adapter) return store.fileOf?.(ref);
        return adapter.baseRow ? store.fileOf?.(adapter.baseRef) : undefined;
    };

    /** The adapter's OWN folder — its weights file's folder, the config beside it — once its files are here. */
    const adapterDirOf = async (ref: string): Promise<string | undefined> => {
        const adapter = adapterOf(ref);
        if (!adapter || (await store.status(ref)) !== 'ready') return undefined;
        const files = adapter.row.source.kind === 'tenant' ? adapter.row.source.files : [];
        const weights = files[0];
        return weights === undefined ? undefined : path.dirname(await deps.pathOf(adapter.row, weights));
    };

    const open = async (ref: string): Promise<HfOpenedModel> => {
        const adapter = adapterOf(ref);
        if (!adapter) return store.open(ref);
        const { row, baseRef, baseRow } = adapter;
        const mismatch = tenantAdapterArchitectureRefusal(row);
        if (mismatch) throw new Error(mismatch);
        if (!baseRow || !(await baseReady(adapter))) {
            // A base unsafe to follow reads absent too, but downloading it cannot help: `pathOf` refuses it as what it is.
            if (baseRow?.source.kind === 'tenant') for (const file of baseRow.source.files) await deps.pathOf(baseRow, file);
            throw new Error(`${TENANT_ADAPTER_BASE_MISSING}: ${baseRef}`);
        }
        // The configuration must be listed beside the selected weights, including nested PEFT bundles.
        const files = row.source.kind === 'tenant' ? row.source.files : [];
        const weightsPath = files[0] ?? '';
        const configPath = weightsPath.slice(0, weightsPath.lastIndexOf('/') + 1) + TENANT_ADAPTER_CONFIG_FILE;
        if (!files.includes(configPath)) throw new Error(`adapter_config_invalid: ${ref}: missing ${configPath}`);
        // The row's first file is its safetensors weights (`tenantCatalogRows`): the store's own open reads it.
        // One installation gives both: a replacement between the two reads would pair two versions.
        const { config, weights } = await deps.fromOneInstall(
            row,
            async () => ({ config: await readAdapterConfig(ref, await deps.pathOf(row, configPath)), weights: await deps.openRow(row) }),
            (opened) => opened.weights.stream.cancel(),
        );
        let base: HfOpenedModel;
        try {
            base = await deps.openRow(baseRow);
        } catch (e) {
            await weights.stream.cancel().catch((cancelError: unknown) => console.error(`[bfi] adapter ${ref}: weights stream not closed: ${String(cancelError)}`));
            throw e;
        }
        const architecture = tenantAdapterSourceOf(row)?.architecture;
        return {
            stream: base.stream,
            bytes: base.bytes,
            ...(base.path ? { path: base.path } : {}),
            loraAdapter: { chunks: weights.stream, totalBytes: weights.bytes, config, ...(architecture ? { architecture } : {}) },
        };
    };

    const download: FileModelStore['download'] = async (ref, onProgress, signal) => {
        const adapter = adapterOf(ref);
        if (!adapter) return store.download(ref, onProgress, signal);
        if (!adapter.baseRow) throw new Error(`${TENANT_ADAPTER_BASE_MISSING}: ${adapter.baseRef}`);
        const total = Math.max(1, adapter.row.bytes);
        const baseShare = Math.min(1, adapter.baseRow.bytes / total);
        if (!(await baseReady(adapter))) {
            await store.download(adapter.baseRef, onProgress ? (f) => onProgress(Math.min(1, f * baseShare)) : undefined, signal);
        }
        // The adapter's own files report a fraction of the row's bytes (base plus adapter): after the base's share.
        await store.download(ref, onProgress ? (f) => onProgress(Math.min(1, baseShare + f)) : undefined, signal);
    };

    return {
        ...store,
        status,
        fileOf,
        adapterDirOf,
        open,
        download,
        anyReady: (refs) => anyModelReady(status, refs),
    };
}
