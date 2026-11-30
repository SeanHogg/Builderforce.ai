/**
 * The root's "keep it current" choice, read from and saved through the host's runs port (`getSchedule` / `setSchedule`). ONE store per root (per port), so the
 * welcome card and the Review tab's card read the same choice and never drift: whichever one saves, both show it. A failed read and a failed save are different
 * things and are told apart.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useRenderTrace, type RenderTrace } from '../../renderTrace';
import type { ReviewKeep, ReviewRunsPort, ReviewScheduleRead } from '../../types';

/** What the host says of the choice beyond the choice itself: what is armed, why it is not, when the next night is, and the last automatic review. All absent from an older host. */
export type ScheduleFacts = Pick<ReviewScheduleRead, 'armed' | 'blocked' | 'nextAt' | 'last'>;

export type ScheduleState =
    | { status: 'loading' }
    | ({
        status: 'ready';
        keep: ReviewKeep;
        saved: boolean;
        /** The choice could not be read (the default is shown). */
        readFailed: boolean;
        /** The choice could not be saved. */
        saveFailed: boolean;
        /** "After every commit" cannot run: the root is in no git repository. */
        noRepository: boolean;
    } & ScheduleFacts);

type ReadyState = Extract<ScheduleState, { status: 'ready' }>;

/** The facts of a host answer, only those it gave. */
const factsOf = (r: ReviewScheduleRead): ScheduleFacts => ({
    ...(r.armed ? { armed: r.armed } : {}),
    ...(r.blocked ? { blocked: r.blocked } : {}),
    ...(r.nextAt !== undefined ? { nextAt: r.nextAt } : {}),
    ...(r.last ? { last: r.last } : {}),
});

/** A ready state with the host's answer applied: its facts replace the old ones (a fact it no longer gives is gone), and the choice stays the one the person made. */
function withAnswer(state: ReadyState, r: ReviewScheduleRead): ReadyState {
    const { armed: _a, blocked: _b, nextAt: _n, last: _l, ...rest } = state;
    return { ...rest, noRepository: r.noRepository === true, ...factsOf(r) };
}

const describeFacts = (r: ReviewScheduleRead): string => `armed=${r.armed ?? '-'} blocked=${r.blocked ?? '-'} nextAt=${r.nextAt ?? '-'} last=${r.last ? `${r.last.kind}:${r.last.outcome}${r.last.runOutcome ? `>${r.last.runOutcome}` : ''}` : '-'}`;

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
                trace('review schedule', `read facts ${describeFacts(r)}`);
                if (seq === this.seq) this.set({ status: 'ready', keep: r.keep, saved: false, readFailed: false, saveFailed: false, noRepository: r.noRepository === true, ...factsOf(r) });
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
        // What the host said of the OLD choice (armed, blocked, next night) is not true of the new one: only the last automatic review stays.
        const last = this.state.status === 'ready' ? this.state.last : undefined;
        this.set({ status: 'ready', keep, saved: false, readFailed: false, saveFailed: false, noRepository, ...(last ? { last } : {}) });
        const patch = (p: { saved?: boolean; saveFailed?: boolean }) => {
            if (this.state.status === 'ready' && this.state.keep === keep) this.set({ ...this.state, ...p });
        };
        /** The host's answer for THIS choice (the save's own, or a re-read), shown with the confirmation; ignored once another choice was made. */
        const apply = (r: ReviewScheduleRead) => {
            trace('review schedule', `save facts ${describeFacts(r)}`);
            if (this.state.status === 'ready' && this.state.keep === keep) this.set({ ...withAnswer(this.state, r), saved: true });
        };
        this.runs.setSchedule(this.rootId, keep).then(
            (answer) => {
                trace('review schedule', `save ok keep=${keep} ${Date.now() - startedAt}ms`);
                patch({ saved: true });
                if (answer) { apply(answer); return; }
                // A host that answers nothing to a save is asked what the save did: "Saved" must not stand in for "armed".
                this.runs.getSchedule?.(this.rootId).then(apply, (e: unknown) => trace('review schedule', `could not re-read the schedule of ${this.rootId}`, asError(e)));
            },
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
