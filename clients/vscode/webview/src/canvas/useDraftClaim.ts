/**
 * WHAT WAS MADE WHILE SIGNED OUT GOES TO THE WORKSPACE THE PERSON SIGNS IN TO, through the web's own claim (`claimPendingDrafts`).
 *
 * Once per sign-in and workspace, whatever number of tokens come after it, and only while the token is for the workspace the host is
 * in: during a switch the two differ, and a draft must not go to the one being left. The claim removes nothing. The session on screen
 * stays on screen if something is on it: once the workspace has it, the host is told and calls it a saved one, in every panel that
 * shows it. With nothing on it, the host is asked for the last saved session, and that one opens unless something was added meanwhile,
 * up to the moment it is on screen.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useBoardSyncOutcome } from '@/components/canvas/useBoardSyncOutcome';
import { isUntouchedDraft, nothingOnBoard, subscribeDrafts } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { mayPushBoards } from '@/lib/localFirst/syncPushRole';
import { bindLocalBoard, claimPendingDrafts, listWorkspaceBoards, readLocalCreationSession, reportStudioFailure } from '@/lib/pendingWork';
import { tenantIdFromToken } from '@/lib/tokenClaims';
import { getToken, onTokenChange, post, request, type InitData } from '../bridge/vscodeBridge';

/**
 * Why the draft is not in the workspace: it could not be taken (to be tried again), another workspace took it (a new draft can be
 * started), the plan has no room, or the role saves nothing there.
 */
export type DraftProblem = 'failed' | 'elsewhere' | 'plan' | 'role';

/**
 * `taken`: the draft on screen is the workspace's from now on, and not yet saved there. `left`: the host was told that the panel goes
 * to another session, which may not be on screen yet.
 */
type Phase = 'idle' | 'claimed' | 'left' | 'taken' | 'elsewhere' | 'failed';

export function useDraftClaim(init: InitData): { problem: DraftProblem | null; retry: () => void; startNew: () => void } {
  const { session, signedIn, tenantId } = init;
  const sessionId = session?.id ?? null;
  const draftId = session?.durable === false ? session.id : null;
  const token = useSyncExternalStore(onTokenChange, getToken, getToken);
  const here = !!session && signedIn && !init.workspacePark && tenantId !== undefined && tenantIdFromToken(token) === String(tenantId);
  const [phase, setPhase] = useState<Phase>('idle');
  const [attempt, setAttempt] = useState(0);
  /** The claim for this sign-in and workspace, under way or done. What an earlier one answers is late. */
  const current = useRef<{ tenantId: number } | null>(null);

  /** The draft the host was told is left. Its last save can come in after the other session is on screen. */
  const [leftId, setLeftId] = useState<string | null>(null);
  const watchedId = draftId ?? (phase === 'left' ? leftId : null);
  // The other panels of this folder are on the same draft, and wait for this one's.
  const held = useSyncExternalStore(subscribeDrafts, () => watchedId !== null && !isUntouchedDraft(watchedId));
  useEffect(() => { if (held) post('session.draft', { step: 'held' }); }, [held, watchedId]);

  useEffect(() => {
    if (!signedIn) {
      current.current = null;
      setPhase('idle');
      return;
    }
    if (!here || tenantId === undefined || current.current?.tenantId === tenantId) return;
    const mine = { tenantId };
    current.current = mine;
    setPhase('idle');
    settle(sessionId, draftId !== null, () => current.current === mine)
      .catch((error: unknown): Phase => { void reportStudioFailure('draftClaim', error); return 'failed'; })
      .then((next) => {
        if (current.current !== mine) return;
        setLeftId(next === 'left' ? sessionId : null);
        setPhase(next);
      });
  // Once per sign-in and workspace: what is on screen is read as it is then.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, signedIn, tenantId, attempt]);

  // A claim that is answered after the screen is gone changes nothing here.
  useEffect(() => () => { current.current = null; }, []);

  // Another draft in place of this one: it is the workspace's as soon as something is on it.
  const shown = useRef(draftId);
  useEffect(() => {
    const was = shown.current;
    shown.current = draftId;
    if (was !== null && draftId !== null && was !== draftId && current.current) setPhase('taken');
  }, [draftId]);

  // Something was put on the draft as the panel was leaving it: the host heard `held`, and keeps it on screen or brings it back.
  useEffect(() => {
    if (phase !== 'left' || !held || draftId === null) return;
    setPhase('taken');
    bindLocalBoard(draftId).catch((error: unknown) => { void reportStudioFailure('draftClaim.stay', error); setPhase('failed'); });
  }, [phase, held, draftId]);

  const taken = phase === 'taken' && draftId !== null;
  useEffect(() => { if (taken) post('session.draft', { step: 'bound' }); }, [taken, draftId]);
  const { planLimited } = useBoardSyncOutcome(draftId ?? '', taken, (savedId) => post('session.draft', { step: 'saved', savedId }));
  const retry = useCallback(() => { current.current = null; setPhase('idle'); setAttempt((was) => was + 1); }, []);
  const startNew = useCallback(() => post('session.draft', { step: 'new' }), []);
  const problem = phase === 'failed' ? 'failed' : draftId === null ? null : phase === 'elsewhere' ? 'elsewhere'
    : !taken ? null : planLimited ? 'plan' : mayPushBoards() ? null : 'role';
  return { problem, retry, startNew };
}

/** Claims every draft of this device that has something on it, and says what became of the session on screen. */
async function settle(sessionId: string | null, draft: boolean, current: () => boolean): Promise<Phase> {
  const { failed } = await claimPendingDrafts();
  if (failed > 0) return 'failed';
  if (sessionId === null) return 'claimed';
  const empty = async () => nothingOnBoard(await readLocalCreationSession(sessionId));
  if (draft && await empty()) {
    const last = await request<{ id: string } | null>('session.lastSaved');
    if (!current()) return 'idle';
    if (last && isUntouchedDraft(sessionId)) {
      post('session.draft', { step: 'left', savedId: last.id });
      return 'left';
    }
  }
  // The person goes on with this one, whatever is on it: from here on it is the workspace's.
  await bindLocalBoard(sessionId);
  if (!draft) return 'claimed';
  return await empty() || (await listWorkspaceBoards()).some((board) => board.sessionId === sessionId) ? 'taken' : 'elsewhere';
}
