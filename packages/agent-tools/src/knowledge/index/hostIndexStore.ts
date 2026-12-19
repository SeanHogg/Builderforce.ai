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
import { readStoredIndexOutcome, writeIndexAtomic, type LoadedIndex } from './persistence.js';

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

    constructor(
        private readonly files: KnowledgeIndexFiles | undefined,
        private readonly path: string | undefined,
        /** Told when the stored index could not be read (the stand-in is then served, never saved). */
        private readonly onUnreadable: (e: unknown) => void = () => {},
    ) {}

    /** The stored index bound to `embedder`, or undefined (the caller builds a fresh one); settles whether that may be saved. */
    async load(embedder: EmbedderPort | undefined): Promise<LoadedIndex | undefined> {
        this.persisted = undefined;
        if (!this.files || !this.path) {
            this.successor = true;
            return undefined;
        }
        const read = await readStoredIndexOutcome(this.files, this.path, embedder);
        this.successor = read.kind !== 'unreadable';
        if (read.kind === 'unreadable') {
            this.unreadable = read.error;
            this.onUnreadable(read.error);
            return undefined;
        }
        if (read.kind === 'none') return undefined;
        this.persisted = read.index.digest();
        return read.index;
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
            await this.files.read(this.path);
            return true;
        } catch (error) {
            this.unreadable = error;
            return false;
        }
    }

    /** Writes `index` over the file (atomically) when it is a successor of it and its digest moved; otherwise writes nothing. */
    async save(index: LoadedIndex): Promise<void> {
        if (!this.files || !this.path || !this.successor) return;
        const digest = index.digest();
        if (digest === this.persisted) return;
        await writeIndexAtomic(this.files, this.path, index.serialize(), digest);
        this.persisted = digest;
    }
}
