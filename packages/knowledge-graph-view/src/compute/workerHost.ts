/**
 * The graph compute worker's message loop, with its two edges (where replies go, how to yield) passed in. It holds graphs
 * resident and runs the named tasks against them with the SAME pure functions the main thread used to run (`tasks/`). It
 * sends back indices, typed arrays and small plain data; never nodes or edges.
 *
 * Tasks yield between steps. Interactive requests can then run ahead of a background task, and a cancellation can
 * reach a task before its next step.
 *
 * Why a factory: the worker file binds it to `self`, and a profiler (or a test) binds it to plain functions, so the loop
 * that is measured is the loop that ships.
 */

import { transferablesOf } from '@builderforce/code/schedule';
import type { WorkerIn, WorkerOut } from './protocol';
import type { IdleTask } from '../useIdleSteps';
import { ComputeStore } from './store';
import { HANDLERS } from './tasks';

export interface WorkerHostDeps {
    /** Sends a reply to the main thread (the worker's postMessage). */
    reply(message: WorkerOut, transfer: Transferable[]): void;
    /** Yields between steps and between tasks (the worker uses setTimeout 0). */
    tick(): Promise<void>;
    /** The task table (default HANDLERS). A profiler passes a wrapped copy. */
    handlers?: typeof HANDLERS;
    /** Default: a new ComputeStore. */
    store?: ComputeStore;
}

export interface WorkerHost {
    handle(message: WorkerIn): void;
    readonly store: ComputeStore;
    /** True when no task is queued or running. */
    idle(): boolean;
}

type Run = Extract<WorkerIn, { type: 'run' }> & { task?: IdleTask<unknown> };

export function createWorkerHost(deps: WorkerHostDeps): WorkerHost {
    const { tick } = deps;
    const handlers = deps.handlers ?? HANDLERS;
    const store = deps.store ?? new ComputeStore();
    const normal: Run[] = [];
    const interactive: Run[] = [];
    const cancelled = new Set<number>();
    let pumping = false;

    const reply = (message: WorkerOut, transfer: Transferable[] = []): void => deps.reply(message, transfer);

    /** True once the task has settled or has been cancelled. */
    function step(run: Run): boolean {
        if (cancelled.delete(run.id)) return true;
        try {
            if (!store.has(run.graph)) throw new Error(`graph ${run.graph} is not resident`);
            const task = run.task ??= (handlers[run.kind] as (s: ComputeStore, r: unknown) => IdleTask<unknown>)(store, run.req);
            if (!task.step()) return false;
            const raw = task.result();
            reply({ type: 'done', id: run.id, graph: run.graph, raw }, transferablesOf(raw));
        } catch (error) {
            reply({ type: 'failed', id: run.id, graph: run.graph, message: error instanceof Error ? error.message : String(error) });
        }
        return true;
    }

    async function pump(): Promise<void> {
        if (pumping) return;
        pumping = true;
        try {
            while (interactive.length || normal.length) {
                const queue = interactive.length ? interactive : normal;
                if (step(queue[0]!)) queue.shift();
                await tick();
            }
        } finally {
            pumping = false;
            cancelled.clear(); // a cancel for a task that had already finished
        }
    }

    function handle(m: WorkerIn): void {
        switch (m.type) {
            case 'load-begin': store.begin(m.graph, m.shell, m.outline); break;
            case 'load-chunk': store.chunk(m.graph, m.field, m.items); break;
            case 'load-end': store.end(m.graph); break;
            case 'drop': store.drop(m.graph); break;
            case 'cancel': cancelled.add(m.id); break;
            case 'run': (m.priority === 'interactive' ? interactive : normal).push({ ...m }); void pump(); break;
        }
    }

    return { handle, store, idle: () => !pumping && interactive.length === 0 && normal.length === 0 };
}
