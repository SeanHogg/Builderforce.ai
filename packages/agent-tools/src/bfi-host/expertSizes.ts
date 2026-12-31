/**
 * What the experts of the downloaded models take, for the fit (`LocalCpuSupport.expertSizes`): the engine reads
 * it from each model file's header, once per state of the file (`suppliedFileStamp`), for the K/V type the load will use.
 * Answers live as long as the reader, in memory only, so none outlives the addon that gave it.
 *
 * Node only (fs, through the stamp).
 */
import type { EXPERT_KV_DTYPE, ExpertSizes, LocalCatalogModel } from '@seanhogg/builderforce-local-inference';
import type { FileModelStore, TenantCatalogSnapshot } from './modelFiles.js';
import { messageOf, reportStoreProblem } from './partFile.js';
import { suppliedFileStamp } from './pinnedFile.js';

/** {@link EXPERT_KV_DTYPE}, which the type holds this to. Its value is not imported: the published package of these tools gets
 *  local-inference from npm, where an older version has no such export and the whole module would fail to load. */
const KV_DTYPE: typeof EXPERT_KV_DTYPE = 'q8_0';

export interface ExpertSizeReaderDeps {
    store: Pick<FileModelStore, 'fileOf'>;
    /** The native engine, which reads one model file (null for a model without experts). None, or one from before that
     *  read, answers no sizes. Called per listing, so asking for a reader does not load the addon. */
    engine: () => { expertSizes?(file: string, options?: { kvDtype?: 'f32' | 'q8_0' }): Promise<ExpertSizes | null> } | undefined;
    report?: (line: string) => void;
}

/** The sizes of those of `rows` that are downloaded and have experts, by ref. Every downloaded one is asked, whatever family it
 *  is listed as: the file says it. With `snapshot`, the files are looked up in that listing (`FileModelStore.status`).
 *  Never rejects: a model it cannot read is left out. */
export type ExpertSizeReader = (rows: readonly Pick<LocalCatalogModel, 'ref'>[], snapshot?: TenantCatalogSnapshot) => Promise<Record<string, ExpertSizes>>;

export function createExpertSizeReader({ store, engine, report = reportStoreProblem }: ExpertSizeReaderDeps): ExpertSizeReader {
    const known = new Map<string, { stamp: string; sizes: Promise<ExpertSizes | null> }>();
    /** What was reported last of each model, so a refresh does not repeat it. */
    const told = new Map<string, string>();

    const sizesIn = async (file: string): Promise<ExpertSizes | null> => {
        const stamp = suppliedFileStamp(file);
        if (stamp === undefined) return null;
        const held = known.get(file);
        if (held?.stamp === stamp) return held.sizes;
        const sizes = engine()?.expertSizes?.(file, { kvDtype: KV_DTYPE });
        if (!sizes) return null;
        const asked = { stamp, sizes };
        known.set(file, asked);
        // A failed read is not kept: the next listing asks again.
        asked.sizes.catch(() => {
            if (known.get(file) === asked) known.delete(file);
        });
        return asked.sizes;
    };

    const sizesOf = async (ref: string, snapshot?: TenantCatalogSnapshot): Promise<ExpertSizes | null> => {
        try {
            const file = await store.fileOf?.(ref, snapshot);
            const sizes = file === undefined ? null : await sizesIn(file);
            told.delete(ref);
            return sizes;
        } catch (e) {
            const why = messageOf(e);
            if (told.get(ref) !== why) report(`[bfi] the expert sizes of ${ref} could not be read, so whether it fits this machine is not known: ${why}`);
            told.set(ref, why);
            return null;
        }
    };

    return async (rows, snapshot) => {
        const found = await Promise.all(rows.map(async ({ ref }) => ({ ref, sizes: await sizesOf(ref, snapshot) })));
        return Object.fromEntries(found.flatMap(({ ref, sizes }) => (sizes ? [[ref, sizes]] : [])));
    };
}
