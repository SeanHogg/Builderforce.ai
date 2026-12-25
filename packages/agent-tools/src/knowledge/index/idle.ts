/**
 * The knowledge index's idle work — re-embedding after a fingerprint change, compaction
 * after churn, persistence — runs when the host is quiet, never on a query's path. A
 * debounced timer: each new request pushes the run back, so a burst of saves costs one
 * pass. The timer never holds the process open.
 */

import type { IdleScheduler } from './contract.js';

/** The default quiet period before the idle pass. */
export const KNOWLEDGE_IDLE_MS = 5_000;

/**
 * One scheduler shared by several owners (a registry's indexes). A scheduler keeps only the last task it was given, so a
 * second owner's request would drop the first's: here each `key` keeps its own last task, and the quiet period runs them all,
 * one after another. A task that fails is reported and does not stop the ones after it.
 */
export function idlePerKey(idle: IdleScheduler, onError: (e: unknown) => void): (key: string) => IdleScheduler {
    const pending = new Map<string, () => Promise<void>>();
    const runAll = async (): Promise<void> => {
        const tasks = [...pending.values()];
        pending.clear();
        for (const task of tasks) await task().catch(onError);
    };
    return (key) => (task) => {
        pending.set(key, task);
        idle(runAll);
    };
}

export function debouncedIdle(delayMs: number = KNOWLEDGE_IDLE_MS, onError?: (e: unknown) => void): IdleScheduler {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running: Promise<void> | undefined;
    let next: (() => Promise<void>) | undefined;
    const fire = (): void => {
        timer = undefined;
        const task = next;
        next = undefined;
        if (!task) return;
        // One pass at a time: a request during a pass re-arms after it.
        running = (running ?? Promise.resolve())
            .then(task)
            .catch((e: unknown) => onError?.(e))
            .finally(() => { running = undefined; });
    };
    return (task) => {
        next = task;
        if (timer) clearTimeout(timer);
        timer = setTimeout(fire, delayMs);
        (timer as { unref?: () => void }).unref?.();
    };
}
