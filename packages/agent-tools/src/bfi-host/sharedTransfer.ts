/**
 * One transfer per key in this process, shared by every caller (`modelFiles.ts`: the picker and
 * provisioning can both ask for one model). Each joiner hears the progress; one cancelling
 * rejects only ITS wait, and the transfer itself is aborted only once every joiner has left.
 */

/** Runs one transfer: progress goes to every joiner, `signal` aborts when the last one leaves. */
export type SharedTransferRun = (key: string, onProgress: (fraction: number) => void, signal: AbortSignal) => Promise<void>;

/** Join (or start) the transfer of `key`. */
export type SharedTransferJoin = (key: string, onProgress?: (fraction: number) => void, signal?: AbortSignal) => Promise<void>;

/** A transfer and who waits on it. */
interface Shared {
    done: Promise<void>;
    listeners: Set<(fraction: number) => void>;
    joiners: number;
    abort: AbortController;
    settled: boolean;
}

export function createSharedTransfers(run: SharedTransferRun): SharedTransferJoin {
    const inFlight = new Map<string, Shared>();

    const start = (key: string): Shared => {
        const abort = new AbortController();
        const listeners = new Set<(fraction: number) => void>();
        const fresh: Shared = {
            listeners,
            joiners: 0,
            abort,
            settled: false,
            done: run(key, (fraction) => listeners.forEach((l) => l(fraction)), abort.signal).finally(() => {
                fresh.settled = true;
                if (inFlight.get(key) === fresh) inFlight.delete(key);
            }),
        };
        // Every joiner awaits it (or has left); a transfer all of them cancelled
        // rejects with nobody listening, which is not an unhandled failure.
        fresh.done.catch(() => {});
        inFlight.set(key, fresh);
        return fresh;
    };

    return async (key, onProgress, signal) => {
        signal?.throwIfAborted();
        const joined = inFlight.get(key) ?? start(key);
        if (onProgress) joined.listeners.add(onProgress);
        joined.joiners++;
        let left = false;
        const leave = (): void => {
            if (left) return;
            left = true;
            if (onProgress) joined.listeners.delete(onProgress);
            if (--joined.joiners === 0 && !joined.settled) joined.abort.abort(signal?.reason);
        };
        try {
            if (!signal) return await joined.done;
            // This caller's cancel rejects ITS wait now; the transfer runs on while
            // another caller still wants it.
            const cancelled = new Promise<never>((_, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason ?? new Error('aborted')), { once: true });
            });
            cancelled.catch(() => {});
            return await Promise.race([joined.done, cancelled]);
        } finally {
            leave();
        }
    };
}
