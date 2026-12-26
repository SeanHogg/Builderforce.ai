/**
 * The vectors an unfinished re-embedding has made so far (OWN-G033), so a rebuild that was interrupted (the editor closed, the
 * embedder failed) goes on where it stopped. {@link PartialVectors.port} is the embedder the rebuild runs on: a card already
 * embedded is answered from here, a new one goes to the real embedder and is kept.
 *
 *   - KEY: the embedder's full fingerprint and the sha-256 of the card's text. Files of another fingerprint are deleted when
 *     the store is opened, never read as this one's.
 *   - FILES: beside the index, one per embedded batch (`<index file>.vectors-<n>`, n from 0 without a gap), each written
 *     atomically and once. A single file would be rewritten whole at every batch.
 *   - CORRUPT: a file that does not verify (its own checksum) is reported and skipped; only its cards are embedded again.
 *   - The vectors are kept exactly as the embedder returned them (float32), so a resumed rebuild gives the same index bytes.
 *
 * A failed write is reported and stops the saving, not the rebuild: the vectors made in this session stay in memory.
 */

import { hashDocText, loadKnowledgeIndex, sha256Hex, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import type { KnowledgeIndexFiles } from './contract.js';
import { deleteIndexFile, writeIndexAtomic } from './persistence.js';

/** "BFPV", version 1. */
const MAGIC = 0x56504642;
const VERSION = 1;
/** magic, version, fingerprint bytes, dims, vector count (u32 each). */
const HEADER_WORDS = 5;
/** A sha-256 in hex. */
const HASH_CHARS = 64;

/** The `n`th partial file of the index at `indexPath`. */
export const partialVectorsPath = (indexPath: string, n: number): string => `${indexPath}.vectors-${n}`;

interface Batch {
    fingerprint: string;
    dims: number;
    vectors: Map<string, Float32Array>;
}

const padded = (n: number): number => Math.ceil(n / 4) * 4;

/** Layout: header · fingerprint (padded to 4) · text hashes (hex) · float32 vectors (this machine's byte order) · checksum of all before it (hex). */
function encode(fingerprint: string, dims: number, hashes: readonly string[], vectors: readonly Float32Array[]): Uint8Array {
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
    bytes.set(text.encode(sha256Hex(bytes.subarray(0, end))), end);
    return bytes;
}

/** The batch in `stored`; throws when it is not one, whole. */
function decode(stored: Uint8Array): Batch {
    const text = new TextDecoder();
    const end = stored.byteLength - HASH_CHARS;
    if (end < HEADER_WORDS * 4 || text.decode(stored.subarray(end)) !== sha256Hex(stored.subarray(0, end))) throw new Error('checksum mismatch');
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

/**
 * Deletes every partial file of the index at `indexPath`, last first (an interrupted delete leaves no gap). `atLeast`: how
 * many this session knows of, looked at even past a gap (another app on the same index may have deleted the first ones).
 */
export async function deletePartialVectors(files: KnowledgeIndexFiles, indexPath: string, atLeast = 0): Promise<void> {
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

    private constructor(
        private readonly embedder: EmbedderPort,
        private readonly files: KnowledgeIndexFiles | undefined,
        private readonly indexPath: string | undefined,
        private readonly report: (e: unknown) => void,
    ) {}

    /** What an earlier rebuild for this same embedder left, if anything. Never rejects: what cannot be read is reported and embedded again. */
    static async open(embedder: EmbedderPort, files: KnowledgeIndexFiles | undefined, indexPath: string | undefined, report: (e: unknown) => void): Promise<PartialVectors> {
        const store = new PartialVectors(embedder, files, indexPath, report);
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
                    batch = decode(bytes);
                } catch (cause) {
                    this.report(new Error(`knowledge index: ${path} is damaged and is ignored; its cards are embedded again`, { cause }));
                    continue;
                }
                if (batch.fingerprint !== this.embedder.fingerprint || batch.dims !== this.embedder.dims) {
                    this.vectors.clear();
                    this.next = 0;
                    await deletePartialVectors(files, indexPath);
                    return;
                }
                for (const [hash, vector] of batch.vectors) this.vectors.set(hash, vector);
            }
        } catch (e) {
            // A failed read or delete: go on with what was read, writing from that file on.
            this.report(e);
        }
    }

    /** Vectors held now. */
    get size(): number {
        return this.vectors.size;
    }

    /**
     * The embedder over this store. `check` runs before every call to the real embedder and may throw to stop the rebuild.
     * After {@link release} it only passes calls through: the finished index keeps it as its embedder.
     */
    port(check: () => void): EmbedderPort {
        const { fingerprint, dims } = this.embedder;
        return {
            fingerprint,
            dims,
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
    async fill(bytes: Uint8Array, check: () => void): Promise<void> {
        let withheld = false;
        const port = this.port(check);
        const draft = loadKnowledgeIndex(bytes, {
            ...port,
            embed: async (texts) => {
                withheld = false;
                await port.embed(texts);
                withheld = true;
                return [];
            },
        });
        try {
            await draft.compact();
        } catch (e) {
            // Anything else (the embedder failed, the rebuild was superseded) left the last batch without its vectors.
            if (!withheld) throw e;
        }
    }

    private async embed(hashes: string[], texts: string[]): Promise<void> {
        const made = await this.embedder.embed(texts);
        if (made.length !== texts.length || made.some((v) => v.length !== this.embedder.dims)) {
            throw new Error(`knowledge index: the embedder returned ${made.length} vectors for ${texts.length} cards, or vectors that are not ${this.embedder.dims} wide`);
        }
        hashes.forEach((hash, i) => this.vectors.set(hash, made[i]!));
        if (this.next === undefined || !this.files || !this.indexPath) return;
        try {
            const bytes = encode(this.embedder.fingerprint, this.embedder.dims, hashes, made);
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
