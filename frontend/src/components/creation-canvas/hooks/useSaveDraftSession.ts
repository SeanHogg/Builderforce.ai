/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { trackActivity } from '@/lib/activity/tracker';
import { faultText } from '@/lib/apiClient';
import { canvasNavigate, canvasSurface } from '@/lib/canvasHost';
import { canvasLensSessionPath } from '@/lib/canvasLens';
import { mayPushBoards } from '@/lib/localFirst/syncPushRole';
import { bindLocalBoard, whenBoardAccepted } from '@/lib/pendingWork';
import { recordedFailure } from '@/lib/reportError';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/**
 * THE way a signed-in person's draft becomes a saved session: whoever asks (the account gate, the Agents tab), the board is
 * bound to the account and the saved one opens. `action` says what it was needed for. Settles once it is done; a failure is
 * said in the session's status line, and answered (else null) for a caller that says it beside its own button.
 */
export function useSaveDraftSession(setClaimingDraft: (claiming: boolean) => void): (action: string) => Promise<string | null> {
  const t = useTranslations('creationCanvas');
  const { sessionId, notify, lens } = useCanvasSessionFacts();
  return useCallback(async (action) => {
    const refuse = (reason: string) => { notify(reason); return reason; };
    trackActivity('creation_account_gate_accepted', { sessionId, metadata: { clientSurface: canvasSurface(), action } });
    setClaimingDraft(true);
    try {
      const id = (await bindLocalBoard(sessionId))?.sessionId ?? sessionId;
      // Share, invite and agents are server actions: they wait for the server to have the board (the button shows its pending state meanwhile).
      // The saved board opens through the lens it was being seen through (Studio stays Studio).
      if (!(await whenBoardAccepted(id))) return refuse(mayPushBoards() ? t('noticeSaveToAccountFailed') : t('sync.state.needsRole'));
      canvasNavigate(canvasLensSessionPath(lens, id));
      return null;
    } catch (error) {
      recordedFailure('Saving a draft session', undefined)(error);
      return refuse(faultText(error, t('noticeSaveToAccountFailed')));
    } finally {
      setClaimingDraft(false);
    }
  }, [lens, notify, sessionId, setClaimingDraft, t]);
}
