/**
 * The root's "keep it current" choice, read from and saved through the host's runs port (`getSchedule` / `setSchedule`). ONE store per root (per port), so the
 * welcome card and the Review tab's card read the same choice and never drift: whichever one saves, both show it. A failed read and a failed save are different
 * things and are told apart.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useRenderTrace, type RenderTrace } from '../../renderTrace';
import type { ReviewKeep, ReviewRunsPort } from '../../types';

export type ScheduleState =
    | { status: 'loading' }
    | {
        status: 'ready';
        keep: ReviewKeep;
        saved: boolean;
        /** The choice could not be read (the default is shown). */
        readFailed: boolean;
        /** The choice could not be saved. */
        saveFailed: boolean;
        /** "After every commit" cannot run: the root is in no git repository. */
        noRepository: boolean;
    };

export interface ReviewSchedule {
    state: ScheduleState;
    choose(keep: ReviewKeep): void;
}

const LOADING: ScheduleState = { status: 'loading' };
const asError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

/** One root's schedule on one port: its state, its readers, and the two host calls. */
class ScheduleStore {
    state: ScheduleState = LOADING;
    private readonly listeners = new Set<() => void>();
    private started = false;
    private seq = 0;

    constructor(private readonly runs: ReviewRunsPort, private readonly rootId: string) {}

    subscribe = (l: () => void): (() => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
    snapshot = (): ScheduleState => this.state;

    private set(next: ScheduleState): void { this.state = next; for (const l of this.listeners) l(); }

    /** Reads the choice once; later readers share the result. */
    read(trace: RenderTrace): void {
        if (this.started || !this.runs.getSchedule) return;
        this.started = true;
        const seq = ++this.seq;
        const startedAt = Date.now();
        trace('review schedule', `read start root=${this.rootId}`);
        this.runs.getSchedule(this.rootId).then(
            (r) => {
                trace('review schedule', `read result keep=${r.keep} noRepository=${r.noRepository === true} ${Date.now() - startedAt}ms${seq === this.seq ? '' : ' (superseded by a choice)'}`);
                if (seq === this.seq) this.set({ status: 'ready', keep: r.keep, saved: false, readFailed: false, saveFailed: false, noRepository: r.noRepository === true });
            },
            (e: unknown) => {
                trace('review schedule', `could not read the schedule of ${this.rootId}`, asError(e));
                if (seq === this.seq) this.set({ status: 'ready', keep: 'ask', saved: false, readFailed: true, saveFailed: false, noRepository: false });
            },
        );
    }

    choose(keep: ReviewKeep, trace: RenderTrace): void {
        const from = this.state.status === 'ready' ? this.state.keep : 'loading';
        if (!this.runs.setSchedule) { trace('review schedule', `choose ignored keep=${keep}: this host cannot save a schedule`); return; }
        trace('review schedule', `choose keep=${keep} from=${from} root=${this.rootId}`);
        const startedAt = Date.now();
        this.seq += 1; // a read still in flight must not overwrite the choice
        const noRepository = this.state.status === 'ready' ? this.state.noRepository : false;
        this.set({ status: 'ready', keep, saved: false, readFailed: false, saveFailed: false, noRepository });
        const patch = (p: { saved?: boolean; saveFailed?: boolean }) => {
            if (this.state.status === 'ready' && this.state.keep === keep) this.set({ ...this.state, ...p });
        };
        this.runs.setSchedule(this.rootId, keep).then(
            () => { trace('review schedule', `save ok keep=${keep} ${Date.now() - startedAt}ms`); patch({ saved: true }); },
            (e: unknown) => { trace('review schedule', `could not save the schedule of ${this.rootId}`, asError(e)); patch({ saveFailed: true }); },
        );
    }
}

const stores = new WeakMap<ReviewRunsPort, Map<string, ScheduleStore>>();

function storeOf(runs: ReviewRunsPort, rootId: string): ScheduleStore {
    let byRoot = stores.get(runs);
    if (!byRoot) { byRoot = new Map(); stores.set(runs, byRoot); }
    let store = byRoot.get(rootId);
    if (!store) { store = new ScheduleStore(runs, rootId); byRoot.set(rootId, store); }
    return store;
}

const NONE = { subscribe: () => () => undefined, snapshot: () => LOADING };

/** `undefined` when the host keeps no schedule (the port lacks the pair), so the card is not shown. */
export function useReviewSchedule(runs: ReviewRunsPort | undefined, rootId: string | null): ReviewSchedule | undefined {
    const enabled = !!runs?.getSchedule && !!runs.setSchedule && !!rootId;
    const trace = useRenderTrace();
    const store = enabled && runs && rootId ? storeOf(runs, rootId) : null;
    const state = useSyncExternalStore(store?.subscribe ?? NONE.subscribe, store?.snapshot ?? NONE.snapshot, store?.snapshot ?? NONE.snapshot);
    useEffect(() => { store?.read(trace); }, [store, trace]);
    const choose = useCallback((keep: ReviewKeep) => { store?.choose(keep, trace); }, [store, trace]);
    return enabled ? { state, choose } : undefined;
}
