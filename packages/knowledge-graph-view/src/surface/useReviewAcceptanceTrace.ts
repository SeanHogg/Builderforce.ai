/**
 * Records the review's acceptance checks (`reviewAcceptance`: placement and parity, PRD 38 Option B+) in the render trace,
 * once per settled graph and sync status: a stale or loading graph records nothing, and the same report is not repeated.
 */
import { useEffect, useRef } from 'react';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { RenderTrace } from '../renderTrace';
import type { SyncStatus } from '../types';
import { reviewAcceptance } from './reviewAcceptance';

export function useReviewAcceptanceTrace(graph: KnowledgeGraph | null | undefined, settled: boolean, status: SyncStatus | null, trace: RenderTrace): void {
    const last = useRef('');
    useEffect(() => {
        if (!settled || !graph) return;
        const report = JSON.stringify({ rootId: graph.scope.rootId, ...reviewAcceptance(graph, status) });
        if (last.current === report) return;
        last.current = report;
        trace('review acceptance', report);
    }, [graph, settled, status, trace]);
}
