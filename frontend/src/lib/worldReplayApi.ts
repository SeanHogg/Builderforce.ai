/**
 * Client for the replay of real activity as Agent World events (api `application/worldReplay/readWorldReplay.ts`): a
 * project's, or one board's, a page at a time. The page's shape is the one the API writes, from `@builderforce/agent-world`.
 */
import type { WorldReplayPage } from '@builderforce/agent-world';
import { apiRequest } from './apiClient';

/** What is replayed. */
export type WorldReplayTarget = { kind: 'project'; projectId: number } | { kind: 'session'; sessionId: string };

export interface WorldReplayQuery {
  /** ms since the epoch; the range spans at most 31 days. */
  from: number;
  to: number;
  /** The last page's cursor; absent for the first page. */
  cursor?: string;
  limit?: number;
}

const targetPath = (target: WorldReplayTarget): string =>
  target.kind === 'project' ? `/api/projects/${target.projectId}` : `/api/creation-sessions/${encodeURIComponent(target.sessionId)}`;

export const worldReplayApi = {
  read: (target: WorldReplayTarget, { from, to, cursor, limit }: WorldReplayQuery): Promise<WorldReplayPage> => {
    const query = new URLSearchParams({ from: String(from), to: String(to) });
    if (cursor) query.set('cursor', cursor);
    if (limit) query.set('limit', String(limit));
    return apiRequest<WorldReplayPage>(`${targetPath(target)}/world-replay?${query}`);
  },
};
