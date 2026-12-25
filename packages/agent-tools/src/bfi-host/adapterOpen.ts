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
 */
import { promises as fs } from 'node:fs';
import {
    tenantAdapterArchitectureRefusal,
    tenantAdapterSourceOf,
    TENANT_ADAPTER_BASE_MISSING,
    TENANT_ADAPTER_CONFIG_FILE,
    type LocalCatalogModel,
} from '@seanhogg/builderforce-local-inference';
import type { HfOpenedModel } from '@seanhogg/builderforce-local-inference/model-store';
import type { FileModelStore } from './modelFiles.js';

export interface TenantAdapterStoreDeps {
    /** The row a ref names (the static catalog, then the tenant rows). */
    rowOf(ref: string): LocalCatalogModel | undefined;
    /** The absolute store path of one artifact-relative file of a tenant row. */
    pathOf(row: LocalCatalogModel, file: string): Promise<string>;
}

/** The parsed `adapter_config.json`: a JSON object, or a typed `adapter_config_invalid`. */
async function readAdapterConfig(ref: string, file: string): Promise<Record<string, unknown>> {
    let parsed: unknown;
    try {
        parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (e) {
        throw new Error(`adapter_config_invalid: ${ref}: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`adapter_config_invalid: ${ref}: not a JSON object`);
    return parsed as Record<string, unknown>;
}

/** `store` with tenant adapter rows opened, checked and downloaded over their base. */
export function withTenantAdapters(store: FileModelStore, deps: TenantAdapterStoreDeps): FileModelStore {
    /** The adapter row a ref names with its base, or undefined for any other row. */
    const adapterOf = (ref: string): { row: LocalCatalogModel; baseRef: string } | undefined => {
        const row = deps.rowOf(ref);
        const adapter = row ? tenantAdapterSourceOf(row) : undefined;
        return row && adapter ? { row, baseRef: adapter.baseRef } : undefined;
    };
    /** Whether the base is a row this store knows AND is downloaded. */
    const baseReady = async (baseRef: string): Promise<boolean> =>
        deps.rowOf(baseRef) !== undefined && (await store.status(baseRef)) === 'ready';

    const status: FileModelStore['status'] = async (ref) => {
        const adapter = adapterOf(ref);
        if (!adapter) return store.status(ref);
        const [own, base] = await Promise.all([store.status(ref), baseReady(adapter.baseRef)]);
        return own === 'ready' && base ? 'ready' : 'absent';
    };

    const open = async (ref: string): Promise<HfOpenedModel> => {
        const adapter = adapterOf(ref);
        if (!adapter) return store.open(ref);
        const { row, baseRef } = adapter;
        const mismatch = tenantAdapterArchitectureRefusal(row);
        if (mismatch) throw new Error(mismatch);
        if (!(await baseReady(baseRef))) {
            // A base unsafe to follow reads absent too, but downloading it cannot help: `pathOf` refuses it as what it is.
            const baseRow = deps.rowOf(baseRef);
            if (baseRow?.source.kind === 'tenant') for (const file of baseRow.source.files) await deps.pathOf(baseRow, file);
            throw new Error(`${TENANT_ADAPTER_BASE_MISSING}: ${baseRef}`);
        }
        // The configuration must be listed beside the selected weights, including nested PEFT bundles.
        const files = row.source.kind === 'tenant' ? row.source.files : [];
        const weightsPath = files[0] ?? '';
        const configPath = weightsPath.slice(0, weightsPath.lastIndexOf('/') + 1) + TENANT_ADAPTER_CONFIG_FILE;
        if (!files.includes(configPath)) throw new Error(`adapter_config_invalid: ${ref}: missing ${configPath}`);
        const config = await readAdapterConfig(ref, await deps.pathOf(row, configPath));
        // The row's first file is its safetensors weights (`tenantCatalogRows`): the store's own open reads it.
        const weights = await store.open(ref);
        let base: HfOpenedModel;
        try {
            base = await store.open(baseRef);
        } catch (e) {
            await weights.stream.cancel().catch((cancelError: unknown) => console.error(`[bfi] adapter ${ref}: weights stream not closed: ${String(cancelError)}`));
            throw e;
        }
        const architecture = tenantAdapterSourceOf(row)?.architecture;
        return {
            stream: base.stream,
            bytes: base.bytes,
            loraAdapter: { chunks: weights.stream, totalBytes: weights.bytes, config, ...(architecture ? { architecture } : {}) },
        };
    };

    const download: FileModelStore['download'] = async (ref, onProgress, signal) => {
        const adapter = adapterOf(ref);
        if (!adapter) return store.download(ref, onProgress, signal);
        const baseRow = deps.rowOf(adapter.baseRef);
        if (!baseRow) throw new Error(`${TENANT_ADAPTER_BASE_MISSING}: ${adapter.baseRef}`);
        const total = Math.max(1, adapter.row.bytes);
        const baseShare = Math.min(1, baseRow.bytes / total);
        if ((await store.status(adapter.baseRef)) !== 'ready') {
            await store.download(adapter.baseRef, onProgress ? (f) => onProgress(Math.min(1, f * baseShare)) : undefined, signal);
        }
        // The adapter's own files report a fraction of the row's bytes (base plus adapter): after the base's share.
        await store.download(ref, onProgress ? (f) => onProgress(Math.min(1, baseShare + f)) : undefined, signal);
    };

    return {
        ...store,
        status,
        open,
        download,
        async anyReady(refs) {
            const states = await Promise.all(refs.map((ref) => status(ref)));
            return states.includes('ready');
        },
    };
}
