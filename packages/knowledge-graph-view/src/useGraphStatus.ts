import { useCallback, useState } from 'react';
import type { GraphStatus, ScopesState } from './graphState';

/**
 * The status of the view's graph and who owns it: the status, the root it was reached for (`statusRootId`) and where the scopes list came from
 * (`scopesState`). One setter changes the status and its root together, so a reader that waits on ONE root never takes another root's status for its own.
 */

export interface GraphStatusState {
    status: GraphStatus;
    statusRootId: string | null;
    scopesState: ScopesState;
    /** Sets the status and the root it belongs to (null: it is about no root: the scopes loading, none listed, the scopes failed). */
    setStatusFor(next: GraphStatus, forRoot: string | null): void;
    setScopesState(next: ScopesState): void;
}

export function useGraphStatus(): GraphStatusState {
    const [status, setStatus] = useState<GraphStatus>('loading');
    const [statusRootId, setStatusRootId] = useState<string | null>(null);
    const [scopesState, setScopesState] = useState<ScopesState>('seen');
    const setStatusFor = useCallback((next: GraphStatus, forRoot: string | null) => { setStatus(next); setStatusRootId(forRoot); }, []);
    return { status, statusRootId, scopesState, setStatusFor, setScopesState };
}
