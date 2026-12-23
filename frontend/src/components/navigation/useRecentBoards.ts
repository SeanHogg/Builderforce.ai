import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useViewerSession } from '@/lib/viewerSession';
import type { CreationSessionSummary } from '@/lib/builderforceApi';
import { fetchRecentCanvases, listPendingDrafts, listWorkspaceBoards, reportStudioFailure, type LocalCreationEntry } from '@/lib/pendingWork';

export interface RecentEntry {
  id: string;
  title: string;
  draft: boolean;
  /** Tied to the currently scoped Project — only meaningful when one is scoped. */
  tied: boolean;
}

/**
 * "WHAT WAS I WORKING ON" — the one loader behind the rail's session list and the
 * header's project switcher: the durable sessions, any account-less draft this browser
 * holds, and the workspace's boards on this device.
 *
 * `refreshKey` re-reads when it changes (the rail passes the route).
 */
export function useRecentBoards(projectId: number | null, refreshKey = '') {
  const t = useTranslations('sessions');
  const { hasTenant } = useViewerSession();
  const [recent, setRecent] = useState<CreationSessionSummary[]>([]);
  const [drafts, setDrafts] = useState<LocalCreationEntry[]>([]);
  const [deviceBoards, setDeviceBoards] = useState<LocalCreationEntry[]>([]);
  /** The read that last settled — `loading` is derived from it, so the effect sets no state synchronously. */
  const [settled, setSettled] = useState<string | null>(null);
  const readKey = `${hasTenant}:${projectId ?? 'all'}:${refreshKey}`;
  const [failed, setFailed] = useState(false);

  /** The device's boards, from the replica: unbound drafts, and the workspace's own boards held here. */
  const readDevice = useCallback(() => Promise.all([listPendingDrafts(), listWorkspaceBoards()])
    .then(([pending, workspace]) => { setDrafts(pending); setDeviceBoards(workspace); setFailed(false); })
    .catch((error: unknown) => { setFailed(true); void reportStudioFailure('useRecentBoards.device', error); }), []);

  useEffect(() => {
    // Read-through and shared with every other reader, so this is not a second request.
    void Promise.all([readDevice(), hasTenant ? fetchRecentCanvases(projectId).then(setRecent) : undefined])
      .finally(() => setSettled(readKey));
  }, [hasTenant, projectId, readDevice, readKey]);

  const held = new Map(deviceBoards.map(board => [board.sessionId, board]));
  const serverIds = new Set(recent.map((session) => session.id));
  const entries: RecentEntry[] = [
    ...drafts.map((draft) => ({ id: draft.sessionId, title: draft.title || t('untitled'), draft: true, tied: false })),
    // The workspace's boards this device holds that the server list does not (yet): made a moment ago, or offline.
    ...deviceBoards
      .filter((board) => !serverIds.has(board.sessionId))
      .map((board) => ({ id: board.sessionId, title: board.title || t('untitled'), draft: false, tied: projectId != null && (board.projectIds ?? []).includes(projectId) })),
    ...recent.map((session) => {
      const board = held.get(session.id);
      const title = board && Date.parse(board.updatedAt) > Date.parse(session.lastActivityAt)
        ? board.title : session.title;
      return {
        id: session.id,
        title: title || t('untitled'),
        draft: false,
        tied: projectId != null && ((session.projectIds ?? []).includes(projectId) || session.folderProjectId === projectId),
      };
    }),
  ];

  return { entries, recent, setRecent, drafts, deviceBoards, readDevice, loading: settled !== readKey, failed };
}
