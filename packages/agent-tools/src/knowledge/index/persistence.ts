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
 *     `<rootId>.r2.idx` for `r2` ({@link indexFileName}). An app with no file of its own yet starts from the older one, cards
 *     and review claims included ({@link olderIndexPaths}, `hostIndexStore.ts`), and never writes to it. ACCEPTED LIMIT: after
 *     that first import, claims an older app saves do not reach the newer file.
 */

import { EMBEDDER_CHAIN, loadKnowledgeIndex, sha256Hex, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import type { KnowledgeIndexFiles } from './contract.js';
import { acceptedRevisions } from './embeddingRevisions.js';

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
 * The index file's names for a root id, one per embedding generation, newest first. The first revision of `revisions` (oldest
 * first) keeps the plain name; a later one is in it. The list is this BUILD's (what its engine may report), not the engine's
 * answer, so every app of this build shares one file whether or not it has an engine.
 */
function indexFileNames(rootId: string, revisions: readonly string[]): string[] {
    const stem = rootFileStem(rootId);
    return revisions.map((revision, i) => `${stem}${i === 0 ? '' : `.${revision}`}${KNOWLEDGE_INDEX_EXT}`).reverse();
}

const buildRevisions = (): readonly string[] => acceptedRevisions(EMBEDDER_CHAIN[0]!);

/** The index file's name for a root id. */
export function indexFileName(rootId: string, revisions: readonly string[] = buildRevisions()): string {
    return indexFileNames(rootId, revisions)[0]!;
}

const join = (dir: string, name: string): string => `${dir.replace(/[\\/]+$/, '')}/${name}`;

/** The absolute directory for `workspaceRoot`. */
export function knowledgeIndexDir(workspaceRoot: string): string {
    return join(workspaceRoot, KNOWLEDGE_INDEX_DIR);
}

/** The absolute index path for `rootId` under `workspaceRoot`. */
export function knowledgeIndexPath(workspaceRoot: string, rootId: string, revisions?: readonly string[]): string {
    return join(knowledgeIndexDir(workspaceRoot), indexFileName(rootId, revisions));
}

/** The absolute paths apps of earlier embedding generations keep this root's index at, newest first; none while there is one generation. */
export function olderIndexPaths(workspaceRoot: string, rootId: string, revisions: readonly string[] = buildRevisions()): string[] {
    return indexFileNames(rootId, revisions).slice(1).map((name) => join(knowledgeIndexDir(workspaceRoot), name));
}

export type LoadedIndex = ReturnType<typeof loadKnowledgeIndex>;

/**
 * What reading the stored index found (G128):
 *   - `loaded`: the stored index, bound to the embedder;
 *   - `none`: no file, an empty one, or bytes that do not load — nothing on disk worth keeping, a fresh index may replace it;
 *   - `unreadable`: the read itself failed (`files.read` rejected: a transient error, a lock). The disk may still hold a good
 *     index, so whatever is built in its place must never be written over it (`hostIndexStore.ts`).
 */
export type StoredIndexRead =
    | { kind: 'loaded'; index: LoadedIndex }
    | { kind: 'none' }
    | { kind: 'unreadable'; error: unknown };

/** Reads and loads the stored index, telling a missing or corrupt file apart from a failed read ({@link StoredIndexRead}). */
export async function readStoredIndexOutcome(files: KnowledgeIndexFiles, path: string, embedder: EmbedderPort | undefined): Promise<StoredIndexRead> {
    let bytes: Uint8Array | undefined;
    try {
        bytes = await files.read(path);
    } catch (error) {
        return { kind: 'unreadable', error };
    }
    if (!bytes || bytes.byteLength === 0) return { kind: 'none' };
    try {
        return { kind: 'loaded', index: loadKnowledgeIndex(bytes, embedder) };
    } catch {
        return { kind: 'none' };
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

/** Write `bytes` to `path` atomically: a sibling temp file, then a rename over it. */
export async function writeIndexAtomic(files: KnowledgeIndexFiles, path: string, bytes: Uint8Array, digest: string): Promise<void> {
    const dir = path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')));
    if (dir) await files.mkdir(dir);
    const temp = `${path}.${digest.slice(0, 12)}.tmp`;
    await files.write(temp, bytes);
    try {
        await files.rename(temp, path);
    } catch (e) {
        await files.remove?.(temp).catch(() => undefined);
        throw e;
    }
}
