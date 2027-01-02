/** Fixtures for the compute tests: a small graph, and a fake worker that records what it was sent and replies when told to. */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { GraphId, WorkerIn, WorkerOut } from './protocol';
import type { WorkerLike } from './workerFactory';

/** A graph of `n` nodes in a chain; fresh arrays and objects every call. */
export function makeGraph(n = 3): KnowledgeGraph {
    const nodes = Array.from({ length: n }, (_, i) => ({ ref: `n${i}`, importance: 1, kind: 'file', label: `n${i}` }));
    const edges = nodes.slice(1).map((node, i) => ({ from: nodes[i]!.ref, to: node.ref, kind: 'references', weight: 1 }));
    return {
        scope: { rootId: 'root', packs: [], digest: '' }, nodes, edges, findings: [],
        stats: { sources: 0, nodes: n, edges: edges.length, stale: 0, truncated: false },
    } as unknown as KnowledgeGraph;
}

export class FakeWorker implements WorkerLike {
    sent: WorkerIn[] = [];
    terminated = false;
    /** Makes a post throw (a DataCloneError) when it returns true. */
    throwOn: ((message: WorkerIn) => boolean) | null = null;
    onmessage: WorkerLike['onmessage'] = null;
    onerror: WorkerLike['onerror'] = null;
    onmessageerror: WorkerLike['onmessageerror'] = null;

    postMessage(message: WorkerIn): void {
        if (this.throwOn?.(message)) throw new Error('DataCloneError');
        this.sent.push(message);
    }

    terminate(): void { this.terminated = true; }

    reply(message: WorkerOut): void { this.onmessage?.({ data: message }); }

    runs(): Array<Extract<WorkerIn, { type: 'run' }>> { return this.sent.filter((m): m is Extract<WorkerIn, { type: 'run' }> => m.type === 'run'); }

    of(type: WorkerIn['type']): WorkerIn[] { return this.sent.filter((m) => m.type === type); }

    done(run: { id: number; graph: GraphId }, raw: unknown): void { this.reply({ type: 'done', id: run.id, graph: run.graph, raw }); }
}

const BUFFERS = { Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array };

/** The same value with every buffer made again here, of the kind it was. */
function madeHere(value: unknown): unknown {
    if (ArrayBuffer.isView(value)) {
        const kind = Object.prototype.toString.call(value).slice('[object '.length, -1), Made = BUFFERS[kind as keyof typeof BUFFERS];
        if (!Made) throw new Error(`testKit: no buffer of kind ${kind}`);
        return new Made(value as unknown as ArrayLike<number>);
    }
    if (Array.isArray(value)) return value.map(madeHere);
    if (Object.prototype.toString.call(value) !== '[object Object]') return value;
    return Object.fromEntries(Object.entries(value as object).map(([key, part]) => [key, madeHere(part)]));
}

/**
 * What the other side of a worker receives. The test page and `structuredClone` may each have a `Float32Array` of their own, and
 * `toEqual` holds two buffers of different constructors unequal whatever is in them: each is made again in this realm, kind and
 * values kept, so an expectation on the whole answer stays as strict as it is without the clone.
 */
export const overTheWire = <T,>(value: T, transfer: Transferable[] = []): T => madeHere(structuredClone(value, { transfer })) as T;

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** Lets the client's microtasks and zero-delay timers run: the load stream yields once per slice, so wait out a generous run of them. */
export const flush = async (): Promise<void> => { for (let i = 0; i < 25; i++) await tick(); };
