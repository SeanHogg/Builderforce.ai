import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { placementKeyOf } from '../placement';
import type { SyncStatus } from '../types';
import { fileNodesOf, outlineView } from './outlineGraph';

/** PRD 38 Option B+ checks. Missing server data and a capped outline carry no verdict. */
export function reviewAcceptance(graph: KnowledgeGraph, status: SyncStatus | null) {
    const files = fileNodesOf(graph);
    const unplaced = files.filter((file) => !placementKeyOf(file)).length;
    const complete = !graph.stats.truncated || outlineView(graph)?.capped === false;
    const placementPass = complete && files.length > 0 ? unplaced * 20 <= files.length : null;
    const server = status?.server;
    const parityPass = status && server && !status.local.truncated && !server.truncated
        ? status.local.files === server.files
        : null;
    return { files: files.length, unplaced, placementPass, local: status?.local.files ?? null, server: server?.files ?? null, parityPass };
}
