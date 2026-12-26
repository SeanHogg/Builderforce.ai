/**
 * Where a root's knowledge index lives on the host, and how it is read and written
 * (docs/done/2026-11.md, deterministic knowledge index archive, "Where it runs"):
 * `<workspace>/.builderforce/knowledge/<rootId>.idx` (the id made file-safe: {@link rootFileStem}),
 * the engine's own serialized bytes.
 *
 *   - read: a missing, unreadable or corrupt file is NO index (a fresh one is built) —
 *     the index is derived data, never the source of truth. An UNREADABLE file (the read
 *     failed) is told apart ({@link readStoredIndexOutcome}): it may still hold a good index,
 *     so the host never writes over it from what it built in its place;
 *   - write: keyed by digest — an unchanged digest writes nothing — and atomic (a temp
 *     file, then a rename), so a crash mid-write leaves the previous index whole;
 *   - generations: an app installed before `r2` rebuilds any index whose vectors are not `r1`'s, so sharing one file with it
 *     would re-embed every card at each change of app. Each embedding generation has its own file: `<rootId>.idx` for `r1`,
 *     `<rootId>.r2.idx` for `r2`, then `.r4.idx` natively or `.r4-web.idx` in the browser ({@link indexFileName}).
 *     An app with no file of its own yet starts from the latest older generation on that host, cards
 *     and review claims included ({@link olderIndexPaths}, `hostIndexStore.ts`), and never writes to it. ACCEPTED LIMIT: after
 *     that first import, claims an older app saves do not reach the newer file. A new default model is a new generation in the
 *     same way (`<rootId>.<model>.<revision>.idx`), and starts from the files of the default before it.
 */

import { sha256Hex, type CooperativeBudget, type EmbedderPort, type loadKnowledgeIndex } from '@seanhogg/builderforce-memory/knowledge';
import { FNV_OFFSET_BASIS, FNV_PRIME, FNV_SECOND_SEED } from '@builderforce/code/hash';
import { createTimeBudget } from '../timeBudgetedYield.js';
import type { KnowledgeIndexFiles } from './contract.js';
import { embeddingGenerations } from './embeddingRevisions.js';
import { loadInSlices } from './engineSlices.js';

/** The directory under a workspace root that holds every root's index. */
export const KNOWLEDGE_INDEX_DIR = '.builderforce/knowledge';
export const KNOWLEDGE_INDEX_EXT = '.idx';

/**
 * A file-safe, collision-free stem for a root id: its readable part plus a short hash of
 * the whole id (two ids that sanitize alike never share a file). The same stem the
 * knowledge host names a root's snapshot and manifest with.
 */
export function rootFileStem(rootId: string): string {
    const readable = rootId.replace(/[^\w.-]+/g, '_').slice(0, 60);
    return `${readable}-${sha256Hex(rootId).slice(0, 10)}`;
}

/**
 * The index file's names for a root id, one per embedding generation, newest first. The first of `revisions` (oldest
 * first, `embeddingGenerations`) keeps the plain name; a later one is in it. The list is this BUILD's (what its engine may report), not the engine's
 * answer, so every app of this build shares one file whether or not it has an engine.
 */
function indexFileNames(rootId: string, revisions: readonly string[]): string[] {
    const stem = rootFileStem(rootId);
    return revisions.map((revision, i) => `${stem}${i === 0 ? '' : `.${revision}`}${KNOWLEDGE_INDEX_EXT}`).reverse();
}

/** The index file's name for a root id. */
export function indexFileName(rootId: string, revisions: readonly string[] = embeddingGenerations()): string {
    return indexFileNames(rootId, revisions)[0]!;
}

const join = (dir: string, name: string): string => `${dir.replace(/[\\/]+$/, '')}/${name}`;

const lastSlash = (path: string): number => Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
/** The folder of `path`; '' when it names none. */
export const dirOf = (path: string): string => path.slice(0, Math.max(lastSlash(path), 0));
/** The file name of `path`. */
export const baseOf = (path: string): string => path.slice(lastSlash(path) + 1);

/** The absolute directory for `workspaceRoot`. */
export function knowledgeIndexDir(workspaceRoot: string): string {
    return join(workspaceRoot, KNOWLEDGE_INDEX_DIR);
}

/** The absolute index path for `rootId` under `workspaceRoot`. */
export function knowledgeIndexPath(workspaceRoot: string, rootId: string, revisions?: readonly string[]): string {
    return join(knowledgeIndexDir(workspaceRoot), indexFileName(rootId, revisions));
}

/** The absolute paths apps of earlier embedding generations keep this root's index at, newest first; none while there is one generation. */
export function olderIndexPaths(workspaceRoot: string, rootId: string, revisions: readonly string[] = embeddingGenerations()): string[] {
    return indexFileNames(rootId, revisions).slice(1).map((name) => join(knowledgeIndexDir(workspaceRoot), name));
}

export type LoadedIndex = ReturnType<typeof loadKnowledgeIndex>;

/**
 * What reading the stored index found (G128):
 *   - `loaded`: the stored index, bound to the embedder;
 *   - `none`: no file, an empty one, or bytes that do not load — nothing on disk worth keeping, a fresh index may replace it;
 *   - `unreadable`: the read itself failed (`files.read` rejected: a transient error, a lock). The disk may still hold a good
 *     index, so whatever is built in its place must never be written over it (`hostIndexStore.ts`).
 * `stamp` tells the bytes read from any others ({@link stampOf}); undefined: there are none.
 */
export type StoredIndexRead =
    | { kind: 'loaded'; index: LoadedIndex; stamp: string }
    | { kind: 'none'; stamp: string | undefined }
    | { kind: 'unreadable'; error: unknown };

/** Words stamped between two looks at the budget. */
const STAMP_SLICE = 1 << 18;

/** What tells the contents of an index file from any others: their length and two 32-bit FNV-1a lanes over their words. Not a security hash. */
export async function stampOf(bytes: Uint8Array, budget: CooperativeBudget): Promise<string> {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const words = bytes.byteLength >>> 2;
    let a = FNV_OFFSET_BASIS;
    let b = FNV_SECOND_SEED;
    for (let from = 0; from < words; from += STAMP_SLICE) {
        if (budget.due()) await budget.pause();
        const to = Math.min(words, from + STAMP_SLICE);
        for (let i = from; i < to; i++) {
            const word = view.getUint32(i * 4, true);
            a = Math.imul(a ^ word, FNV_PRIME);
            b = Math.imul(b ^ word, FNV_PRIME);
        }
    }
    for (let i = words * 4; i < bytes.byteLength; i++) {
        a = Math.imul(a ^ bytes[i]!, FNV_PRIME);
        b = Math.imul(b ^ bytes[i]!, FNV_PRIME);
    }
    return `${bytes.byteLength}:${a >>> 0}:${b >>> 0}`;
}

/** Reads and loads the stored index, telling a missing or corrupt file apart from a failed read ({@link StoredIndexRead}). */
export async function readStoredIndexOutcome(
    files: KnowledgeIndexFiles, path: string, embedder: EmbedderPort | undefined, budget: CooperativeBudget = createTimeBudget(),
): Promise<StoredIndexRead> {
    let bytes: Uint8Array | undefined;
    try {
        bytes = await files.read(path);
    } catch (error) {
        return { kind: 'unreadable', error };
    }
    if (!bytes || bytes.byteLength === 0) return { kind: 'none', stamp: undefined };
    const stamp = await stampOf(bytes, budget);
    try {
        return { kind: 'loaded', index: await loadInSlices(bytes, embedder, budget), stamp };
    } catch {
        return { kind: 'none', stamp };
    }
}

/** The stored index, bound to `embedder`; undefined when there is none, it does not load, or it cannot be read. */
export async function readStoredIndex(files: KnowledgeIndexFiles, path: string, embedder: EmbedderPort | undefined): Promise<LoadedIndex | undefined> {
    const read = await readStoredIndexOutcome(files, path, embedder);
    return read.kind === 'loaded' ? read.index : undefined;
}

/** Deletes `path`. A host that cannot delete empties it: every reader here takes an empty file for an absent one. */
export async function deleteIndexFile(files: KnowledgeIndexFiles, path: string): Promise<void> {
    await (files.remove ? files.remove(path) : files.write(path, new Uint8Array()));
}

/** Write `bytes` to `path` atomically: a sibling temp file, then a rename over it. `beforeRename` may throw to leave `path` as it is. */
export async function writeIndexAtomic(files: KnowledgeIndexFiles, path: string, bytes: Uint8Array, digest: string, beforeRename?: () => void): Promise<void> {
    const dir = dirOf(path);
    if (dir) await files.mkdir(dir);
    const temp = `${path}.${digest.slice(0, 12)}.tmp`;
    await files.write(temp, bytes);
    try {
        beforeRename?.();
        await files.rename(temp, path);
    } catch (e) {
        await files.remove?.(temp).catch(() => undefined);
        throw e;
    }
}
