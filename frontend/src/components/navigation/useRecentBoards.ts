import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useViewerSession } from '@/lib/viewerSession';
import type { CreationSessionSummary } from '@/lib/builderforceApi';
import { followDeviceRead, keepEqual } from '@/lib/localFirst/followDeviceRead';
import { heldById, newerTitle } from './heldBoardTitles';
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
 * `refreshKey` re-reads when it changes (the rail passes the route). The device's boards are also read
 * again as the replica changes (`followDeviceRead`), so a board first written once it is on screen is listed.
 */
export function useRecentBoards(projectId: number | null, refreshKey = '') {
  const t = useTranslations('sessions');
  const { hasTenant, tenantId } = useViewerSession();
  const [recent, setRecent] = useState<CreationSessionSummary[]>([]);
  const [drafts, setDrafts] = useState<LocalCreationEntry[]>([]);
  const [deviceBoards, setDeviceBoards] = useState<LocalCreationEntry[]>([]);
  /** The read that last settled — `loading` is derived from it, so the effect sets no state synchronously. */
  const [settled, setSettled] = useState<string | null>(null);
  // The workspace is part of it: a switch does not reload the page.
  const readKey = `${hasTenant}:${tenantId ?? ''}:${projectId ?? 'all'}:${refreshKey}`;
  const [failed, setFailed] = useState(false);

  /** The device's boards, from the replica: unbound drafts, and the workspace's own boards held here. */
  const readDevice = useCallback(() => Promise.all([listPendingDrafts(), listWorkspaceBoards()])
    .then(([pending, workspace]) => { setDrafts((previous) => keepEqual(previous, pending)); setDeviceBoards((previous) => keepEqual(previous, workspace)); setFailed(false); })
    .catch((error: unknown) => { setFailed(true); void reportStudioFailure('useRecentBoards.device', error); }), []);

  useEffect(() => {
    let current = true;
    // Read-through and shared with every other reader, so this is not a second request.
    const follow = followDeviceRead(readDevice);
    void Promise.all([follow.first, hasTenant ? fetchRecentCanvases(projectId).then((sessions) => { if (current) setRecent(sessions); }) : undefined])
      .finally(() => { if (current) setSettled(readKey); });
    return () => { current = false; follow.stop(); };
  }, [hasTenant, projectId, readDevice, readKey]);

  const entries = useMemo<RecentEntry[]>(() => {
    const held = heldById(deviceBoards);
    const serverIds = new Set(recent.map((session) => session.id));
    return [
      ...drafts.map((draft) => ({ id: draft.sessionId, title: draft.title || t('untitled'), draft: true, tied: false })),
      // The workspace's boards this device holds that the server list does not (yet): made a moment ago, or offline.
      ...deviceBoards
        .filter((board) => !serverIds.has(board.sessionId))
        .map((board) => ({ id: board.sessionId, title: board.title || t('untitled'), draft: false, tied: projectId != null && (board.projectIds ?? []).includes(projectId) })),
      ...recent.map((session) => ({
        id: session.id,
        title: newerTitle(session, held) || t('untitled'),
        draft: false,
        tied: projectId != null && ((session.projectIds ?? []).includes(projectId) || session.folderProjectId === projectId),
      })),
    ];
  }, [deviceBoards, drafts, projectId, recent, t]);

  return { entries, recent, setRecent, drafts, deviceBoards, readDevice, loading: settled !== readKey, failed };
}

export type RecentBoards = ReturnType<typeof useRecentBoards>;
