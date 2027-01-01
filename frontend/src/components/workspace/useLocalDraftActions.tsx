// No `'use client'`: this module exports a hook, imported only by client components.

import { useCallback, useMemo, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/components/ToastProvider';
import { SessionActionBar } from '@/components/creation-sessions/SessionActionBar';
import { mergeLocalCreationSessions, removeLocalCreationSession, reportStudioFailure, updateLocalCreationSession, type LocalCreationEntry } from '@/lib/pendingWork';

/**
 * The rename / move / merge / delete actions for boards held ONLY in this browser (never saved
 * to a workspace). Every edit changes the device's own replica, then `onChanged` re-reads the
 * list; a failed edit is reported, never swallowed. Returns the action bar for a session id that
 * is one of `drafts`, and `null` for anything else (a workspace board has no local-only actions).
 */
export function useLocalDraftActions(drafts: readonly LocalCreationEntry[], onChanged: () => void): (sessionId: string) => ReactNode {
  const t = useTranslations('sessionManagement');
  const failure = t('failed');
  const toast = useToast();
  const edit = useCallback(async (work: Promise<unknown>) => {
    try {
      await work;
    } catch (error) {
      void reportStudioFailure('PendingDraftsNotice.edit', error);
      // The editor stays open on rejection. Keep storage details out of its error text.
      throw new Error(failure);
    } finally {
      onChanged();
    }
  }, [onChanged, failure]);

  /** These boards are this device's alone: a change it answers it cannot make (the board is gone, or is no longer its own) has failed. */
  const change = useCallback((sessionId: string, patch: { title: string } | { folder: string | null }) => edit((async () => {
    if (await updateLocalCreationSession(sessionId, patch)) throw new Error('This device cannot change the session: it no longer holds it as its own');
  })()), [edit]);

  // The folders these drafts already sit in — the move picker offers the list rather than a blank box.
  const folderNames = useMemo(
    () => [...new Set(drafts.map((draft) => draft.folder).filter((folder): folder is string => !!folder))].sort((a, b) => a.localeCompare(b)),
    [drafts],
  );
  const sessions = useMemo(() => drafts.map(({ sessionId: id, title, folder }) => ({ id, title, folder })), [drafts]);
  const byId = useMemo(() => new Map(sessions.map((session) => [session.id, session])), [sessions]);

  return useCallback((sessionId: string) => {
    const draft = byId.get(sessionId);
    if (!draft) return null;
    return (
      <SessionActionBar
        session={draft}
        folders={folderNames}
        mergeCandidates={sessions.filter((candidate) => candidate.id !== sessionId)}
        onRename={(title) => change(sessionId, { title })}
        onMove={(folder) => change(sessionId, { folder })}
        onMerge={(sourceId) => edit(mergeLocalCreationSessions(sessionId, [sourceId]))}
        onDelete={() => edit(removeLocalCreationSession(sessionId)).catch(() => { toast.error(failure); })}
        localOnly
      />
    );
  }, [byId, sessions, edit, change, folderNames, toast, failure]);
}
