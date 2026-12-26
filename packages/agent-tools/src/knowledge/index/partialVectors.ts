/**
 * The vectors an unfinished re-embedding has made so far (OWN-G033), so a rebuild that was interrupted (the editor closed, the
 * embedder failed) goes on where it stopped. {@link PartialVectors.port} is the embedder the rebuild runs on: a card already
 * embedded is answered from here, a new one goes to the real embedder and is kept.
 *
 *   - KEY: the embedder's full fingerprint and the sha-256 of the card's text. Files of another fingerprint are deleted when
 *     the store is opened, never read as this one's.
 *   - FILES: beside the index, one per embedded batch (`<index file>.vectors-<n>`, n from 0 without a gap), each written
 *     atomically and once. A single file would be rewritten whole at every batch.
 *   - LEFTOVERS: a write that was cut off leaves its temp file, and a gap in the numbers hides the files after it. A host that
 *     lists its folder ({@link KnowledgeIndexFiles.list}) deletes by the name they all start with; without it, by number.
 *   - CORRUPT: a file that does not verify (its own checksum) is reported and skipped; only its cards are embedded again.
 *   - The vectors are kept exactly as the embedder returned them (float32), so a resumed rebuild gives the same index bytes.
 *
 * A failed write is reported and stops the saving, not the rebuild: the vectors made in this session stay in memory.
 */

import { hashDocText, Sha256, type CooperativeBudget } from '@seanhogg/builderforce-memory/knowledge';
import type { CountedVectors, HostEmbedderPort, KnowledgeIndexFiles } from './contract.js';
import { compactInSlices, loadInSlices } from './engineSlices.js';
import { baseOf, deleteIndexFile, dirOf, writeIndexAtomic } from './persistence.js';
import { createTimeBudget } from '../timeBudgetedYield.js';

/** "BFPV", version 1. */
const MAGIC = 0x56504642;
const VERSION = 1;
/** magic, version, fingerprint bytes, dims, vector count (u32 each). */
const HEADER_WORDS = 5;
/** A sha-256 in hex. */
const HASH_CHARS = 64;

/** The `n`th partial file of the index at `indexPath`. */
export const partialVectorsPath = (indexPath: string, n: number): string => `${indexPath}.vectors-${n}`;

/** Bytes hashed between two looks at the budget. */
const HASH_SLICE = 1 << 18;

async function checksum(bytes: Uint8Array): Promise<string> {
    const hash = new Sha256();
    const budget = createTimeBudget();
    for (let at = 0; at < bytes.byteLength; at += HASH_SLICE) {
        hash.update(bytes.subarray(at, at + HASH_SLICE));
        if (budget.due()) await budget.pause();
    }
    return hash.hex();
}

interface Batch {
    fingerprint: string;
    dims: number;
    vectors: Map<string, Float32Array>;
}

const padded = (n: number): number => Math.ceil(n / 4) * 4;

/** Layout: header · fingerprint (padded to 4) · text hashes (hex) · float32 vectors (this machine's byte order) · checksum of all before it (hex). */
async function encode(fingerprint: string, dims: number, hashes: readonly string[], vectors: readonly Float32Array[]): Promise<Uint8Array> {
    const text = new TextEncoder();
    const name = text.encode(fingerprint);
    const hashesAt = HEADER_WORDS * 4 + padded(name.length);
    const vectorsAt = hashesAt + hashes.length * HASH_CHARS;
    const end = vectorsAt + vectors.length * dims * 4;
    const bytes = new Uint8Array(end + HASH_CHARS);
    new Uint32Array(bytes.buffer, 0, HEADER_WORDS).set([MAGIC, VERSION, name.length, dims, hashes.length]);
    bytes.set(name, HEADER_WORDS * 4);
    bytes.set(text.encode(hashes.join('')), hashesAt);
    const floats = new Float32Array(bytes.buffer, vectorsAt, vectors.length * dims);
    vectors.forEach((v, i) => floats.set(v, i * dims));
    bytes.set(text.encode(await checksum(bytes.subarray(0, end))), end);
    return bytes;
}

/** The batch in `stored`; throws when it is not one, whole. */
async function decode(stored: Uint8Array): Promise<Batch> {
    const text = new TextDecoder();
    const end = stored.byteLength - HASH_CHARS;
    if (end < HEADER_WORDS * 4 || text.decode(stored.subarray(end)) !== await checksum(stored.subarray(0, end))) throw new Error('checksum mismatch');
    // A copy, so the typed views below are aligned whatever buffer the host read into.
    const bytes = stored.slice(0, end);
    const [magic, version, nameLength, dims, count] = new Uint32Array(bytes.buffer, 0, HEADER_WORDS) as unknown as [number, number, number, number, number];
    if (magic !== MAGIC || version !== VERSION) throw new Error(`unknown format (version ${version})`);
    const hashesAt = HEADER_WORDS * 4 + padded(nameLength);
    const vectorsAt = hashesAt + count * HASH_CHARS;
    if (vectorsAt + count * dims * 4 !== end) throw new Error('wrong length');
    const hashes = text.decode(bytes.subarray(hashesAt, vectorsAt));
    const floats = new Float32Array(bytes.buffer, vectorsAt, count * dims);
    const vectors = new Map<string, Float32Array>();
    for (let i = 0; i < count; i++) vectors.set(hashes.slice(i * HASH_CHARS, (i + 1) * HASH_CHARS), floats.subarray(i * dims, (i + 1) * dims));
    return { fingerprint: text.decode(bytes.subarray(HEADER_WORDS * 4, HEADER_WORDS * 4 + nameLength)), dims, vectors };
}

/** The partial files of the index at `indexPath` by name, temp files of cut-off writes included; undefined where the host cannot list. */
export async function listPartialVectors(files: KnowledgeIndexFiles, indexPath: string): Promise<string[] | undefined> {
    const dir = dirOf(indexPath);
    const prefix = `${baseOf(indexPath)}.vectors-`;
    return (await files.list?.(dir))?.filter((name) => name.startsWith(prefix)).map((name) => `${dir}/${name}`);
}

/**
 * Deletes every partial file of the index at `indexPath`. `alone`: no other app can be writing one now (this one holds the
 * `rebuild` lock), so the temp files go too. Where the host cannot list, by number, last first (an interrupted delete leaves
 * no gap): `atLeast` is how many this session knows of, looked at even past a gap (another app may have deleted the first ones).
 */
export async function deletePartialVectors(files: KnowledgeIndexFiles, indexPath: string, alone: boolean, atLeast = 0): Promise<void> {
    const listed = await listPartialVectors(files, indexPath);
    if (listed) {
        for (const path of listed) if (alone || /-\d+$/.test(path)) await deleteIndexFile(files, path);
        return;
    }
    const present: string[] = [];
    for (let n = 0; ; n++) {
        const path = partialVectorsPath(indexPath, n);
        if ((await files.read(path))?.byteLength) present.push(path);
        else if (n >= atLeast) break;
    }
    for (const path of present.reverse()) await deleteIndexFile(files, path);
}

export class PartialVectors {
    private readonly vectors = new Map<string, Float32Array>();
    /** The number of the next file to write; undefined: nothing is saved (no files, or a write failed). */
    private next: number | undefined;
    private released = false;
    /** Cards embedded in this session: how many the model did not read whole, and how many the engine told of at all. */
    private readonly read = { cut: 0, told: 0 };

    private constructor(
        private readonly embedder: HostEmbedderPort,
        private readonly files: KnowledgeIndexFiles | undefined,
        private readonly indexPath: string | undefined,
        private readonly report: (e: unknown) => void,
        /** See {@link deletePartialVectors}. */
        private readonly alone: boolean,
    ) {}

    /** What an earlier rebuild for this same embedder left, if anything. Never rejects: what cannot be read is reported and embedded again. */
    static async open(embedder: HostEmbedderPort, files: KnowledgeIndexFiles | undefined, indexPath: string | undefined, report: (e: unknown) => void, alone = false): Promise<PartialVectors> {
        const store = new PartialVectors(embedder, files, indexPath, report, alone);
        if (files && indexPath) await store.resume(files, indexPath);
        return store;
    }

    private async resume(files: KnowledgeIndexFiles, indexPath: string): Promise<void> {
        this.next = 0;
        try {
            for (;; this.next++) {
                const path = partialVectorsPath(indexPath, this.next);
                const bytes = await files.read(path);
                if (!bytes?.byteLength) return;
                let batch: Batch;
                try {
                    batch = await decode(bytes);
                } catch (cause) {
                    this.report(new Error(`knowledge index: ${path} is damaged and is ignored; its cards are embedded again`, { cause }));
                    continue;
                }
                if (batch.fingerprint !== this.embedder.fingerprint || batch.dims !== this.embedder.dims) {
                    this.vectors.clear();
                    this.next = 0;
                    await deletePartialVectors(files, indexPath, this.alone);
                    return;
                }
                for (const [hash, vector] of batch.vectors) this.vectors.set(hash, vector);
            }
        } catch (e) {
            // A failed read or delete: go on with what was read, writing from that file on.
            this.report(e);
        }
    }

    /** Of the vectors held now: cards too long for the model, whose end it did not read, and cards of which that is not known. */
    get cutCards(): { cut: number; unknown: number } {
        return { cut: this.read.cut, unknown: this.vectors.size - this.read.told };
    }

    /** Vectors held now. */
    get size(): number {
        return this.vectors.size;
    }

    /**
     * The embedder over this store. `check` runs before every call to the real embedder and may throw to stop the rebuild.
     * After {@link release} it only passes calls through: the finished index keeps it as its embedder.
     */
    port(check: () => void): HostEmbedderPort {
        const { fingerprint, dims, ranking } = this.embedder;
        return {
            fingerprint,
            dims,
            ...(ranking ? { ranking } : {}),
            embed: async (texts) => {
                if (this.released) return this.embedder.embed(texts);
                const hashes = texts.map(hashDocText);
                const missing = new Map<string, string>();
                hashes.forEach((hash, i) => { if (!this.vectors.has(hash)) missing.set(hash, texts[i]!); });
                if (missing.size > 0) {
                    check();
                    await this.embed([...missing.keys()], [...missing.values()]);
                }
                return hashes.map((hash) => this.vectors.get(hash)!);
            },
        };
    }

    /**
     * Embeds every card the compaction of the serialized index `bytes` would ask for and this store lacks. Only the
     * compaction itself knows which those are, so one is started on a draft that is thrown away: its embedder keeps each
     * batch here and hands back no vectors, and the engine refuses a short answer before it codes a card or builds a graph.
     */
    async fill(bytes: Uint8Array, check: () => void, budget: CooperativeBudget): Promise<void> {
        let withheld = false;
        const port = this.port(check);
        const draft = await loadInSlices(bytes, {
            ...port,
            embed: async (texts) => {
                withheld = false;
                await port.embed(texts);
                withheld = true;
                return [];
            },
        }, budget);
        try {
            await compactInSlices(draft, budget);
        } catch (e) {
            // Anything else (the embedder failed, the rebuild was superseded) left the last batch without its vectors.
            if (!withheld) throw e;
        }
    }

    private async embed(hashes: string[], texts: string[]): Promise<void> {
        const { vectors: made, cutTokens }: CountedVectors = await this.embedder.embedCounted?.(texts) ?? { vectors: await this.embedder.embed(texts) };
        if (made.length !== texts.length || made.some((v) => v.length !== this.embedder.dims)) {
            throw new Error(`knowledge index: the embedder returned ${made.length} vectors for ${texts.length} cards, or vectors that are not ${this.embedder.dims} wide`);
        }
        hashes.forEach((hash, i) => this.vectors.set(hash, made[i]!));
        if (cutTokens) {
            this.read.told += cutTokens.length;
            this.read.cut += cutTokens.filter((tokens) => tokens > 0).length;
        }
        if (this.next === undefined || !this.files || !this.indexPath) return;
        try {
            const bytes = await encode(this.embedder.fingerprint, this.embedder.dims, hashes, made);
            // A random temp name: two apps may embed the same cards for the same index at once, and the last rename wins whole.
            await writeIndexAtomic(this.files, partialVectorsPath(this.indexPath, this.next), bytes, crypto.randomUUID().replace(/-/g, ''));
            this.next++;
        } catch (e) {
            this.next = undefined;
            this.report(e);
        }
    }

    /** How many files this session read or wrote. */
    get fileCount(): number {
        return this.next ?? 0;
    }

    /** The rebuild is over: drops the vectors from memory. The files stay until {@link deletePartialVectors}. */
    release(): void {
        this.released = true;
        this.vectors.clear();
    }
}
