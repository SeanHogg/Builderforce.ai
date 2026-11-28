/** The root's "keep it current" choice, read from and saved through the host's runs port (`getSchedule` / `setSchedule`). */

import { useCallback, useEffect, useState } from 'react';
import type { ReviewKeep, ReviewRunsPort } from '../../types';

export type ScheduleState =
    | { status: 'loading' }
    | { status: 'ready'; keep: ReviewKeep; saved: boolean; failed: boolean };

export interface ReviewSchedule {
    state: ScheduleState;
    choose(keep: ReviewKeep): void;
}

/** `undefined` when the host keeps no schedule (the port lacks the pair), so the card is not shown. */
export function useReviewSchedule(runs: ReviewRunsPort | undefined, rootId: string | null): ReviewSchedule | undefined {
    const enabled = !!runs?.getSchedule && !!runs.setSchedule && !!rootId;
    const [state, setState] = useState<ScheduleState>({ status: 'loading' });

    useEffect(() => {
        if (!enabled || !runs?.getSchedule || !rootId) return undefined;
        let current = true;
        setState({ status: 'loading' });
        runs.getSchedule(rootId).then(
            (keep) => { if (current) setState({ status: 'ready', keep, saved: false, failed: false }); },
            () => { if (current) setState({ status: 'ready', keep: 'ask', saved: false, failed: true }); },
        );
        return () => { current = false; };
    }, [enabled, runs, rootId]);

    const choose = useCallback((keep: ReviewKeep) => {
        if (!runs?.setSchedule || !rootId) return;
        setState({ status: 'ready', keep, saved: false, failed: false });
        runs.setSchedule(rootId, keep).then(
            () => setState((s) => (s.status === 'ready' && s.keep === keep ? { ...s, saved: true } : s)),
            () => setState((s) => (s.status === 'ready' && s.keep === keep ? { ...s, failed: true } : s)),
        );
    }, [runs, rootId]);

    return enabled ? { state, choose } : undefined;
}
