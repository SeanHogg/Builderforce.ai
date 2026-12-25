/**
 * The host index's persisted revision (G128): the file a root's index lives in (`persistence.ts`), the digest last written to
 * or loaded from it, and whether the live engine may replace it.
 *
 * The rule: the engine may be written over the file only while it is a SUCCESSOR of what the file holds — loaded from it, or
 * built where there was nothing worth keeping (no file, an empty or corrupt one: derived data). When the read itself failed
 * (`unreadable`: a transient error, a lock) the host serves a fresh index in its place and seeds it, but that index holds only
 * what this session wrote (the seed's code cards, never the reviews' claims an earlier session stored), so writing it would
 * clobber the last good file. Nothing is saved until the file reads again ({@link PersistedIndexStore.readableAgain}), when
 * the host drops the stand-in and the next use loads the file. A dropped engine (a commit whose rollback failed) is no
 * successor either until the next load settles it again ({@link PersistedIndexStore.forget}).
 *
 * What the stand-in may acknowledge: whatever the next load re-derives (the seed's code cards: every load re-seeds). A write
 * nothing re-derives (a review's graph, a review's retire) must not be acknowledged on it — retiring the stand-in would discard
 * it — so the host asks {@link PersistedIndexStore.persistable} first and, while the file still cannot be read, refuses it
 * with {@link IndexUnreadableError}. A host with no file (in memory) is always a successor: nothing there changes.
 */

import type { EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import type { KnowledgeIndexFiles } from './contract.js';
import { deleteIndexFile, readStoredIndexOutcome, writeIndexAtomic, type LoadedIndex } from './persistence.js';

/** Beside the index at `path`: present while it holds cards without a vector ({@link PersistedIndexStore.save}). */
export const unembeddedMarkerPath = (path: string): string => `${path}.unembedded`;

/** A write nothing re-derives was refused: the live engine is a stand-in for a stored index that cannot be read (`cause`). */
export class IndexUnreadableError extends Error {
    constructor(cause: unknown) {
        super('knowledge index: the stored index cannot be read; a write it could not keep is refused until it reads again', { cause });
        this.name = 'IndexUnreadableError';
    }
}

export class PersistedIndexStore {
    /** The digest the file holds as far as this session knows (loaded or last written); undefined: unknown or none. */
    private persisted: string | undefined;
    /** The live engine descends from the file ({@link load}); false before a load, after an unreadable one and after {@link forget}. */
    private successor = false;
    /** Why the file last failed to read (an unreadable load, or a {@link readableAgain} that still failed). */
    private unreadable: unknown;
    /** The marker is on disk, as far as this session knows. */
    private marked = false;
    /** The file the live engine was loaded from: `path`, or an earlier generation's. */
    private source: string | undefined;

    constructor(
        private readonly files: KnowledgeIndexFiles | undefined,
        private readonly path: string | undefined,
        /** Told when the stored index could not be read (the stand-in is then served, never saved). */
        private readonly onUnreadable: (e: unknown) => void = () => {},
        /** Earlier generations' files for this root, newest first: read while `path` holds no index, never written or deleted. */
        private readonly olderPaths: readonly string[] = [],
    ) {
        this.source = path;
    }

    /** The stored index bound to `embedder`, or undefined (the caller builds a fresh one); settles whether that may be saved. */
    async load(embedder: EmbedderPort | undefined): Promise<LoadedIndex | undefined> {
        this.persisted = undefined;
        if (!this.files || !this.path) {
            this.successor = true;
            return undefined;
        }
        this.source = this.path;
        for (const path of [this.path, ...this.olderPaths]) {
            const read = await readStoredIndexOutcome(this.files, path, embedder);
            this.successor = read.kind !== 'unreadable';
            if (read.kind === 'unreadable') {
                this.unreadable = read.error;
                this.onUnreadable(read.error);
                return undefined;
            }
            if (read.kind === 'none') continue;
            this.source = path;
            if (!this.imported) this.persisted = read.index.digest();
            return read.index;
        }
        return undefined;
    }

    /** The live engine came from an earlier generation's file: `path` does not hold it until the next {@link save}. */
    get imported(): boolean {
        return this.source !== this.path;
    }

    /** Whether the live engine may be saved over the file (a write on it can be persisted). */
    get persistable(): boolean {
        return this.successor;
    }

    /** Throws {@link IndexUnreadableError} with why the file last failed to read. */
    refuse(): never {
        throw new IndexUnreadableError(this.unreadable);
    }

    /** The engine was dropped with its revision: nothing is saved until the next {@link load}. */
    forget(): void {
        this.persisted = undefined;
        this.successor = false;
    }

    /**
     * After an unreadable load: whether the file reads now (present or not). When it does, the stand-in engine must be
     * dropped so the next use loads the file. False whenever the engine already is a successor, or there is no file.
     */
    async readableAgain(): Promise<boolean> {
        if (this.successor || !this.files || !this.path) return false;
        try {
            // As far as the next load will read: an earlier generation's file only while the one before it holds nothing.
            for (const path of [this.path, ...this.olderPaths]) if ((await this.files.read(path))?.byteLength) break;
            return true;
        } catch (error) {
            this.unreadable = error;
            return false;
        }
    }

    /**
     * Writes `index` over the file (atomically) when it is a successor of it and its digest moved; otherwise writes nothing.
     * Whether the file holds `index` now. `unembedded`: some of its cards were written while its stored vectors could not be
     * extended (no embedder, or another revision's), which the file itself does not say: a marker beside it does, written
     * before it and deleted once an index without such cards is saved ({@link hasUnembedded}).
     */
    async save(index: LoadedIndex, unembedded: boolean): Promise<boolean> {
        if (!this.files || !this.path || !this.successor) return false;
        const digest = index.digest();
        if (unembedded && !this.marked) await this.mark(this.files, this.path, true);
        if (digest !== this.persisted) {
            await writeIndexAtomic(this.files, this.path, index.serialize(), digest);
            this.persisted = digest;
            this.source = this.path;
        }
        if (!unembedded && this.marked) await this.mark(this.files, this.path, false);
        return true;
    }

    /** Whether an earlier session, or another app on the same file, saved cards that have no vector yet (see {@link save}). */
    async hasUnembedded(): Promise<boolean> {
        if (!this.files || !this.source || !this.successor) return false;
        try {
            const found = !!(await this.files.read(unembeddedMarkerPath(this.source)))?.byteLength;
            // An earlier generation's marker is read like its file: never this one's to delete.
            this.marked = found && !this.imported;
            return found;
        } catch (error) {
            this.onUnreadable(error);
            return false;
        }
    }

    private async mark(files: KnowledgeIndexFiles, path: string, on: boolean): Promise<void> {
        const marker = unembeddedMarkerPath(path);
        if (on) await writeIndexAtomic(files, marker, Uint8Array.of(1), 'marker');
        // Another app on the same index may have deleted it already.
        else if ((await files.read(marker))?.byteLength) await deleteIndexFile(files, marker);
        this.marked = on;
    }
}
