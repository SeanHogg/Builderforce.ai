/**
 * Fixtures for the host knowledge-index tests: in-memory files, a manual idle scheduler,
 * a deterministic embedder and a small symbol-indexed workspace.
 */

import { vi } from 'vitest';
import { createKnowledgeIndex, srcRef, type EmbedderPort, type IndexDoc, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { IdleScheduler, KnowledgeIndexFiles } from './contract.js';
import type { SymbolFile } from './seedCode.js';

export interface MemoryFiles extends KnowledgeIndexFiles {
    store: Map<string, Uint8Array>;
    reads: string[];
    writes: string[];
    renames: Array<[string, string]>;
}

export function memoryFiles(): MemoryFiles {
    const f: MemoryFiles = {
        store: new Map(), reads: [], writes: [], renames: [],
        async read(path) { f.reads.push(path); return f.store.get(path); },
        async write(path, bytes) { f.writes.push(path); f.store.set(path, bytes.slice()); },
        async rename(from, to) {
            f.renames.push([from, to]);
            const b = f.store.get(from);
            if (!b) throw new Error(`no ${from}`);
            f.store.set(to, b);
            f.store.delete(from);
        },
        async mkdir() {},
        async remove(path) { f.store.delete(path); },
    };
    return f;
}

/** `files` as a disk two apps share: they can list a folder and create a file exclusively, so they take locks (`indexLock.ts`). */
export function sharedDisk(files: MemoryFiles = memoryFiles()): MemoryFiles {
    files.list = async (dir) => [...files.store.keys()].filter((p) => p.startsWith(`${dir}/`)).map((p) => p.slice(dir.length + 1)).filter((name) => !name.includes('/'));
    files.createExclusive = async (path, text) => {
        if (files.store.has(path)) return false;
        files.store.set(path, new TextEncoder().encode(text));
        return true;
    };
    return files;
}

/** The switch over {@link flakyReads}: while on, every read of the files rejects with `error` (a transient failure, a lock). */
export interface FlakyReads {
    readonly error: Error;
    fail(on: boolean): void;
}

/** Makes `files.read` reject while the returned switch is on; reads pass through otherwise. */
export function flakyReads(files: MemoryFiles): FlakyReads {
    const read = files.read.bind(files);
    const error = new Error('EBUSY: the index file is locked');
    let failing = false;
    files.read = async (path) => {
        if (failing) throw error;
        return read(path);
    };
    return { error, fail: (on) => { failing = on; } };
}

type Engine = { upsert(docs: IndexDoc[]): Promise<void>; restore(journal: unknown): void };

/**
 * Makes every engine upsert write its cards and then reject (`engine down`) — after `beforeFail` (a park inside the write
 * gate, a flag) when given — and every rollback (`restore`) reject too (`restore failed`): a commit then drops the host's
 * engine (`hostIndexCommit.ts`). `vi.restoreAllMocks()` undoes it.
 */
export function failCommitAndRollback(beforeFail?: () => Promise<void> | void): void {
    const engineProto = Object.getPrototypeOf(createKnowledgeIndex()) as Engine;
    const original = engineProto.upsert;
    vi.spyOn(engineProto, 'upsert').mockImplementation(async function (this: Engine, docs: IndexDoc[]) {
        await original.call(this, docs);
        await beforeFail?.();
        throw new Error('engine down');
    });
    vi.spyOn(engineProto, 'restore').mockImplementation(() => { throw new Error('restore failed'); });
}

/** A promise the test settles by hand. */
export function deferred<T = void>(): { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void } {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

/** `p`, or a rejection naming the hang when it has not settled within `ms`: a deadlock fails the test instead of stalling it. */
export function withinGuard<T>(p: Promise<T>, ms = 2_000): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const guard = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`did not settle within ${ms} ms`)), ms); });
    return Promise.race([p, guard]).finally(() => clearTimeout(timer));
}

/** Whether `p` is still pending after `ms` (it is not awaited further). */
export async function pendingAfter(p: Promise<unknown>, ms = 30): Promise<boolean> {
    const pending = Symbol('pending');
    const timeout = new Promise<symbol>((resolve) => setTimeout(() => resolve(pending), ms));
    return (await Promise.race([p.then(() => undefined, () => undefined), timeout])) === pending;
}

/** A code graph of `n` file nodes under `rootId` (no edges): file `i` is `src/mod<i % 7>/file<i>.ts`, numbered from `from`. */
export function fileGraph(rootId: string, n: number, from = 0): KnowledgeGraph {
    const refs = Array.from({ length: n }, (_, i) => srcRef(rootId, `src/mod${(i + from) % 7}/file${i + from}.ts`));
    return {
        scope: { rootId, packs: ['code'], digest: 'd' },
        nodes: refs.map((ref, i) => ({ ref, kind: 'file', label: `file${i + from}.ts`, pack: 'code', importance: 0.5, origin: 'extracted' })),
        edges: [], findings: [], stats: { sources: n, nodes: n, stale: 0, truncated: false },
    } as never;
}

export interface ManualIdle extends IdleScheduler {
    pending(): boolean;
    run(): Promise<void>;
}

export function manualIdle(): ManualIdle {
    let task: (() => Promise<void>) | undefined;
    const idle = ((t: () => Promise<void>) => { task = t; }) as ManualIdle;
    idle.pending = () => !!task;
    idle.run = async () => {
        const t = task;
        task = undefined;
        await t?.();
    };
    return idle;
}

/** Character-bucket vectors, L2-normalised: deterministic, and similar text is close. */
export function bucketEmbedder(fingerprint = 'bucket-v1', dims = 16): EmbedderPort & { calls: number } {
    const port = {
        fingerprint, dims, calls: 0,
        async embed(texts: string[]) {
            port.calls += texts.length;
            return texts.map((t) => {
                const v = new Float32Array(dims);
                for (const ch of t.toLowerCase()) {
                    const i = ch.charCodeAt(0) % dims;
                    v[i] = (v[i] ?? 0) + 1;
                }
                const n = Math.hypot(...v) || 1;
                return v.map((x) => x / n);
            });
        },
    };
    return port;
}

/** {@link bucketEmbedder} that records every text it embedded and first runs `before` (a park, a failure), when one is set. */
export function scriptedEmbedder(fingerprint: string): EmbedderPort & { texts: string[]; before?: (texts: string[]) => Promise<void> | void } {
    const base = bucketEmbedder(fingerprint);
    const port: ReturnType<typeof scriptedEmbedder> = {
        fingerprint, dims: base.dims, texts: [],
        async embed(texts) {
            await port.before?.(texts);
            port.texts.push(...texts);
            return base.embed(texts);
        },
    };
    return port;
}

const fn = (name: string, line = 1) => ({ name, kind: 'function' as const, line, exported: true });

export const WORKSPACE_FILES: SymbolFile[] = [
    { path: 'src/billing/invoice.ts', symbols: [fn('createInvoice'), fn('voidInvoice', 20)] },
    { path: 'src/billing/stripeWebhook.ts', symbols: [fn('handleStripeWebhook')] },
    { path: 'src/auth/session.ts', symbols: [fn('resolveMembership')] },
    { path: 'src/net/retryPolicy.ts', symbols: [fn('retryPolicy'), fn('backoffDelay', 9)] },
    { path: 'README.md', symbols: [] },
];
