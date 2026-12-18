/**
 * The host index's read/write gate (DEFER-G023): a graph upsert writes its cards in slices and yields between them, a
 * compaction re-embeds asynchronously, and an engine read is itself asynchronous (a search awaits its query embedding). So a
 * read must neither START while a write is part-way through nor still be RUNNING when the write's first change lands —
 * either way it would score a half-written index, or hand back a digest for a state that never exists at rest.
 *
 *   - {@link ReadGate.read}: waits while any write is queued or running, then counts itself in flight until it settles;
 *   - {@link ReadGate.write}: marks itself queued FIRST (so reads arriving from then on wait: no writer starvation), waits
 *     for the writes queued before it (writes never overlap), then for the reads already in flight to drain, then runs. The
 *     work's failure propagates as it is, and the gate opens again either way.
 *
 * A read that never settles (a hung embedder) must not hold every later write: the drain is bounded by
 * {@link READ_DRAIN_TIMEOUT_MS}. When it runs out the write proceeds, `onDrainTimeout` is told, and the stuck reads are
 * abandoned — no later write waits for them; if one does settle, it may have seen part of that write.
 *
 * Re-entry: a read issued from INSIDE the running write's own async context (a compaction that calls an embedder which reads
 * the index) runs at once against the live index — the writer already holds exclusivity — instead of queueing behind the
 * write it is part of, which would wait forever (the drain timeout bounds only a write waiting on reads, never a read
 * waiting on a write). The context is carried by node's `AsyncLocalStorage`, resolved lazily through
 * `process.getBuiltinModule` because this module is also bundled for the browser (the `knowledge-index` barrel). Where there
 * is none (a browser), re-entry is NOT detected: a write's own work must not read through the gate there, or it waits on
 * itself forever.
 *
 * A write issued from inside the running write would queue behind its own tail and never start: with the async context
 * available it is refused at once (`ReadGate: nested write`), so the mistake fails loudly instead of hanging.
 *
 * The read rule: a read must not await a write. Work the write needs from a read path (the warm embedder) is still fetched
 * before the write where it can be, so the write's own reads stay few (and none at all in a browser).
 */

/** Longest a write waits for the reads already running before it proceeds without them. */
export const READ_DRAIN_TIMEOUT_MS = 10_000;

/** Starts a timer; returns its cancel. */
export type GateTimer = (fire: () => void, ms: number) => () => void;

export interface ReadGateOptions {
    /** Told (with the reason) when a write stops waiting for reads that never settled. */
    onDrainTimeout: (e: Error) => void;
    drainTimeoutMs?: number;
    /** Default: `setTimeout` / `clearTimeout`. Tests inject one. */
    timer?: GateTimer;
}

const realTimer: GateTimer = (fire, ms) => {
    const t = setTimeout(fire, ms);
    return () => clearTimeout(t);
};

/**
 * One turn of the event loop: a macrotask, after every pending microtask. A `MessageChannel` message where there is one
 * (node, browsers, workers), so a test's fake timers do not hold it; `setTimeout` otherwise.
 */
function nextTurn(): Promise<void> {
    const Channel = (globalThis as { MessageChannel?: typeof MessageChannel }).MessageChannel;
    if (!Channel) return new Promise<void>((resolve) => setTimeout(resolve, 0));
    return new Promise<void>((resolve) => {
        const channel = new Channel();
        channel.port1.onmessage = () => {
            channel.port1.close();
            channel.port2.close();
            resolve();
        };
        channel.port2.postMessage(undefined);
    });
}

/** The slice of node's `AsyncLocalStorage` the gate uses: which write (if any) the current async context runs inside. */
interface WriteContext {
    getStore(): object | undefined;
    run<R>(store: object, fn: () => R): R;
}

/** A fresh `AsyncLocalStorage` on node; undefined in a browser (no `process.getBuiltinModule`), where re-entry goes undetected. */
function newWriteContext(): WriteContext | undefined {
    const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process;
    const hooks = proc?.getBuiltinModule?.('node:async_hooks') as { AsyncLocalStorage?: new () => WriteContext } | undefined;
    return hooks?.AsyncLocalStorage ? new hooks.AsyncLocalStorage() : undefined;
}

export class ReadGate {
    private inFlight = 0;
    /** Bumped when a drain times out: reads started before it are abandoned and no longer counted. */
    private epoch = 0;
    private drainedWaiters: Array<() => void> = [];
    /** Writes queued or running; reads wait while there are any. */
    private writers = 0;
    /** The newest write's completion: what a read waits on, and what the next write queues behind. */
    private tail: Promise<void> = Promise.resolve();
    private readonly drainTimeoutMs: number;
    private readonly timer: GateTimer;
    private readonly context = newWriteContext();
    /** The running write's identity, as its async context carries it; undefined between writes. */
    private running: object | undefined;

    constructor(private readonly options: ReadGateOptions) {
        this.drainTimeoutMs = options.drainTimeoutMs ?? READ_DRAIN_TIMEOUT_MS;
        this.timer = options.timer ?? realTimer;
    }

    /** Reads currently counted as running (between passing the gate and settling, unless abandoned). */
    get reading(): number {
        return this.inFlight;
    }

    /** `work` once no write is queued or running; a write that starts meanwhile waits for it to settle (within the bound). */
    async read<T>(work: () => Promise<T> | T): Promise<T> {
        // Issued from inside the running write (re-entry): the writer holds exclusivity, so it reads the live index now.
        const inside = this.context?.getStore();
        if (inside !== undefined && inside === this.running) return await work();
        while (this.writers > 0) await this.tail;
        const epoch = this.epoch;
        this.inFlight++;
        try {
            return await work();
        } finally {
            if (epoch === this.epoch && --this.inFlight === 0) this.wakeDrained();
        }
    }

    /** `work` after every earlier write, with new reads held and the reads already running drained first. */
    async write<T>(work: () => Promise<T>): Promise<T> {
        // Issued from inside the running write: it would wait on its own tail forever. Refused (the promise rejects) before
        // it touches the queue, so the outer write goes on.
        const inside = this.context?.getStore();
        if (inside !== undefined && inside === this.running) throw new Error('ReadGate: nested write');
        this.writers++;
        const before = this.tail;
        let finish!: () => void;
        this.tail = new Promise<void>((resolve) => { finish = resolve; });
        try {
            await before;
            const waited = this.inFlight > 0;
            await this.drain();
            // A read counts as settled when its work does, but its caller resumes a few microtasks later — and may then read
            // the index again WITHOUT the gate, synchronously (the host index's `nearDuplicates`, a caller checking what it
            // just read). A write that waited for reads gives them one turn of the event loop first, so no caller of a drained
            // read resumes after the write's first change. (A write that stages its work before the gate, as the host
            // index's commit does, has nothing else left to await before that change.) A write with no reads in flight does
            // not wait the turn.
            if (waited) await nextTurn();
            const self = {};
            this.running = self;
            return await (this.context ? this.context.run(self, work) : work());
        } finally {
            // Writes never overlap, so the running identity cleared here is this write's (an async task it left behind that
            // reads later no longer matches, and queues like any other read).
            this.running = undefined;
            this.writers--;
            finish();
        }
    }

    private drain(): Promise<void> {
        if (this.inFlight === 0) return Promise.resolve();
        return new Promise<void>((resolve) => {
            let cancel: (() => void) | undefined;
            const wake = (): void => {
                cancel?.();
                resolve();
            };
            this.drainedWaiters.push(wake);
            cancel = this.timer(() => {
                this.drainedWaiters = this.drainedWaiters.filter((w) => w !== wake);
                const stuck = this.inFlight;
                this.epoch++;
                this.inFlight = 0;
                this.options.onDrainTimeout(new Error(
                    `knowledge index: ${stuck} read(s) still running after ${this.drainTimeoutMs} ms; the write proceeds without them`,
                ));
                resolve();
            }, this.drainTimeoutMs);
        });
    }

    private wakeDrained(): void {
        const waiters = this.drainedWaiters;
        this.drainedWaiters = [];
        for (const wake of waiters) wake();
    }
}
