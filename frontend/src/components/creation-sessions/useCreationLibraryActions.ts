import { canvasSessionPath } from '@/lib/canvas/canvasHost';
import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { SESSION_REFUSAL_TEXTS, isSessionRefusal } from '@builderforce/creation-canvas-contract';
import { useBulkResult } from '@/components/collection/useBulkResult';
import type { BulkAction } from '@/components/collection/collectionTypes';
import { useToast } from '@/components/ToastProvider';
import { ApiRequestError } from '@/lib/apiClient';
import { creationSessionFoldersApi, creationSessionsApi } from '@/lib/builderforceApi';
import { openedBoardHref } from '@/lib/openedBoardHref';
import { useNameKeptNotice } from '@/components/navigation/useBoardRenames';
import { setSessionArchived } from '@/lib/canvas/archiveSession';
import { boardsAreSent, sendAfterReturn } from '@/lib/canvas/boardsSent';
import { renameBoard } from '@/lib/canvas/renameBoard';
import { updateLocalCreationSession } from '@/lib/pendingWork';
import { trackActivity } from '@/lib/activity/tracker';
import type { CreationLibraryItem, CreationLibraryResource } from '@/domains/canvas/domain/creationLibrary';

/**
 * WRITING to the Create library — opening an item, and everything that can be done
 * to one.
 *
 * ── OPENING IS THE POINT ─────────────────────────────────────────────────────────
 * `open` is what makes the unified list honest. A canvas navigates to its session; a
 * build, workflow, chat, project or agent asks its `…/open` endpoint to MATERIALISE
 * one and navigates to that. Both land on `/create/<id>`, which is why they belong in
 * one list — the old layout drew the second case as a lesser row shape purely because
 * the session row did not exist yet, a fact the person clicking has no stake in.
 *
 * The switch below is the only place that difference is visible, and it is exhaustive
 * on {@link CreationLibraryResource}'s closed union, so a sixth source cannot be added
 * without deciding how it opens.
 */
export interface CreationLibraryActions {
  open: (item: CreationLibraryItem) => Promise<void>;
  /** Archive, or restore when the library is showing the archived reading. */
  archive: (ids: string[]) => Promise<void>;
  remove: (ids: string[]) => Promise<void>;
  merge: (targetId: string, sourceIds: string[]) => Promise<void>;
  /** Why these cannot be merged just now, in the person's own words; null: they can. */
  refuseMerge: (ids: string[]) => Promise<string | null>;
  pin: (item: CreationLibraryItem) => Promise<void>;
  duplicate: (sessionId: string) => Promise<void>;
  share: (sessionId: string) => void;
  rename: (sessionId: string, title: string) => Promise<void>;
  move: (sessionId: string, folderName: string | null) => Promise<void>;
  linkProject: (sessionId: string, projectId: number) => Promise<void>;
  unlinkProject: (sessionId: string, projectId: number) => Promise<void>;
}

interface Ports {
  /** The reading the library is showing — archive TOGGLES against it. */
  status: 'active' | 'archived';
  /** Re-read the library after a write. */
  reload: () => void;
  /** Re-read the folder list after a write that can create one. */
  reloadFolders: () => void;
  /** Drop the bulk selection after a write that can invalidate it. */
  clearSelection: () => void;
}

/** Takes merges into `targetId` back, the last one first: an earlier one cannot come apart while a later one stands on it. */
export async function unmergeSessions(targetId: string, mergeIds: readonly string[]): Promise<void> {
  for (const mergeId of [...mergeIds].reverse()) await creationSessionsApi.unmerge(targetId, mergeId);
}

/** Deleted sessions are back: what was changed on this device meanwhile is sent. */
export const sessionsCameBack = (ids: string[]): void => { void sendAfterReturn(ids); };

/** The workspace's own "not now", which is told in the person's words. Anything else is for whoever asked. */
const REFUSED = { expectedErrors: [409] };
const isRefused = (error: unknown): error is ApiRequestError => error instanceof ApiRequestError && error.status === 409;

/** Turn a record into the session it opens as. Exhaustive by the union, not by a
 *  default branch — see the module header. */
async function openResource(resource: CreationLibraryResource) {
  switch (resource.type) {
    case 'ideProject':
      return { opened: await creationSessionsApi.openIdeProject(Number(resource.id)), extra: { surface: 'app' } };
    case 'project':
      return { opened: await creationSessionsApi.openProject(Number(resource.id)), extra: undefined };
    case 'workflow':
    case 'chat':
    case 'agent':
      return { opened: await creationSessionsApi.openResource(resource.type, resource.id), extra: undefined };
  }
}

export function useCreationLibraryActions({ status, reload, reloadFolders, clearSelection }: Ports): CreationLibraryActions {
  const router = useRouter();
  const sayNameKept = useNameKeptNotice();
  const toast = useToast();
  const tw = useTranslations('agentWorldShell');

  const open = useCallback(async (item: CreationLibraryItem) => {
    if (item.sessionId) {
      router.push(openedBoardHref({ sessionId: item.sessionId, objectId: item.focusObjectId }));
      return;
    }
    if (!item.resource) return;
    const { opened, extra } = await openResource(item.resource);
    router.push(openedBoardHref(opened, extra));
  }, [router]);

  // What is done from a tile's own menu is told, and taken back, as the bulk bar does it.
  const { tell } = useBulkResult('creation-session', { refetch: reload, undoMerge: unmergeSessions, cameBack: sessionsCameBack });

  /** Does it to each, tells what was done with its Undo, and answers with what went wrong, for each that failed. */
  const doToEach = useCallback(async (action: BulkAction, ids: string[], act: (id: string) => Promise<unknown>): Promise<unknown[]> => {
    const outcomes = await Promise.allSettled(ids.map(act));
    clearSelection();
    reload();
    const succeeded = ids.filter((_id, at) => outcomes[at]?.status === 'fulfilled');
    if (succeeded.length > 0) tell({ action, succeeded, skipped: [] });
    return outcomes.flatMap((outcome): unknown[] => (outcome.status === 'rejected' ? [outcome.reason] : []));
  }, [clearSelection, reload, tell]);

  // The three write paths every surface shares. One item is the same call with a
  // one-entry list, so the single-item action bar and the bulk bar cannot drift on
  // what "archive" or "delete" actually does.
  const archive = useCallback(async (ids: string[]) => {
    const archived = status !== 'archived';
    const failures = await doToEach(archived ? 'archive' : 'restore', ids, (id) => setSessionArchived(id, archived));
    if (failures.length > 0) throw failures[0];
  }, [doToEach, status]);

  const remove = useCallback(async (ids: string[]) => {
    const failures = await doToEach('delete', ids, (id) => creationSessionsApi.remove(id, REFUSED));
    // Agents at work in one keep it; that is for the person to end.
    if (failures.some(isRefused)) toast.error(tw('sessionDeleteBusy'));
    const others = failures.filter((failure) => !isRefused(failure));
    if (others.length > 0) throw others[0];
  }, [doToEach, toast, tw]);

  const refuseMerge = useCallback(async (ids: string[]) => (await boardsAreSent(ids) ? null : tw('sessionUnsent')), [tw]);

  const merge = useCallback(async (targetId: string, sourceIds: string[]) => {
    const why = await refuseMerge([targetId, ...sourceIds]);
    if (why !== null) { toast.error(why); return; }
    const mergeIds: string[] = [];
    try {
      // Sequential: each merge rewrites the target's graph, so they cannot race.
      for (const sourceSessionId of sourceIds) mergeIds.push((await creationSessionsApi.merge(targetId, { sourceSessionId }, REFUSED)).mergeId);
    } catch (error) {
      if (!isRefused(error)) throw error;
      toast.error(tw(isSessionRefusal(error.code) ? SESSION_REFUSAL_TEXTS[error.code] : 'sessionFailed'));
    } finally {
      // Those that were made before one failed can be taken back too.
      if (mergeIds.length > 0) tell({ action: 'merge', succeeded: sourceIds.slice(0, mergeIds.length), skipped: [], mergeIds }, { targetId });
      clearSelection();
      reload();
    }
  }, [clearSelection, refuseMerge, reload, tell, toast, tw]);

  return {
    open,
    archive,
    remove,
    merge,
    refuseMerge,
    pin: useCallback(async (item: CreationLibraryItem) => {
      if (!item.sessionId) return;
      await creationSessionsApi.pin(item.sessionId, !item.pinned);
      reload();
    }, [reload]),
    duplicate: useCallback(async (sessionId: string) => {
      const copy = await creationSessionsApi.duplicate(sessionId);
      reload();
      router.push(canvasSessionPath(copy.session.id));
    }, [reload, router]),
    share: useCallback((sessionId: string) => {
      trackActivity('creation_session_shared', { sessionId, metadata: { clientSurface: 'web', intent: 'open_share' } });
      router.push(canvasSessionPath(sessionId, { share: '1' }));
    }, [router]),
    rename: useCallback(async (sessionId: string, title: string) => {
      const outcome = await renameBoard(sessionId, { title });
      if (outcome.kind === 'refused') throw outcome.error;
      if (outcome.kind === 'kept') sayNameKept(title);
      reload();
    }, [reload, sayNameKept]),
    move: useCallback(async (sessionId: string, folderName: string | null) => {
      // On the device first, like a rename; the server is asked only for a board whose folder is its to change.
      if (await updateLocalCreationSession(sessionId, { folder: folderName })) {
        const folderId = folderName ? (await creationSessionFoldersApi.ensure(folderName)).folder.id : null;
        await creationSessionsApi.update(sessionId, { folderId });
      }
      reloadFolders();
      reload();
    }, [reload, reloadFolders]),
    linkProject: useCallback(async (sessionId: string, projectId: number) => {
      await creationSessionsApi.linkProject(sessionId, projectId);
      reload();
    }, [reload]),
    unlinkProject: useCallback(async (sessionId: string, projectId: number) => {
      await creationSessionsApi.unlinkProject(sessionId, projectId);
      reload();
    }, [reload]),
  };
}
