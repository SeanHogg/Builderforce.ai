'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import { isLocalCreationSession, legacyBoardId } from '@/domains/canvas/domain/boardId';
import { BOARD_PLAN_LIMIT_CODE } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { bindLocalBoard, rememberLastCanvas } from '@/lib/pendingWork';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { BoardMediaIssues } from './BoardMediaIssues';
import { useBoardMediaIssues } from './useBoardMediaIssues';
import { useBoardSyncOutcome } from './useBoardSyncOutcome';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { readModelComparison } from '@/lib/modelComparisonRequest';
import { PlanLimitError } from '@/lib/planLimitError';
import { usePlanLimitWall } from '@/components/usePlanLimitWall';
import { faultMessage } from '@/lib/apiClient';
import { isWorkspaceReading, workspaceViewDefinition } from '@/lib/workspaceViews';
import { canvasLensDefinition, canvasLensSessionPath, type CanvasLens } from '@/lib/canvasLens';
import { canvasSurfaceDefinition, isCanvasSurfaceId, type CanvasSurfaceId } from '@/lib/canvasSurfaces';

/**
 * A board surface, or the timeline of a video identified by `focus`.
 * `?build=1` is the legacy spelling of `surface=app`, kept because published deep links
 * still carry it. Anything else, the retired `graph` board and a focus-only bookmark included, opens the lens's own view:
 * the World, which reveals the object on its ground.
 */
function entrySurface(params: { get: (name: string) => string | null }): CanvasSurfaceId | null {
  const asked = params.get('surface');
  if (asked === 'timeline' && params.get('focus')) return asked;
  if (isCanvasSurfaceId(asked) && canvasSurfaceDefinition(asked).scope === 'board') return asked;
  return params.get('build') === '1' ? 'app' : null;
}

/** How many times this route was opened: the shell keeps the board, so a second visit to one object looks the same but for this. */
let openings = 0;
const nextOpening = (): number => { openings += 1; return openings; };

/** Registers the workspace entry with the shell that retains the board. */
export default function CreationSessionClient({ sessionId, lens = 'canvas' }: { sessionId: string; lens?: CanvasLens }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, hasTenant, authReady } = useAuth();
  const t = useTranslations('creationCanvas');
  const boundFor = useRef<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const planDismissed = dismissedFor === sessionId;
  // A board of an older build is named `local-<uuid>` in a bookmark or a pointer; it is the same
  // board under its plain id (the legacy import re-keyed it once), so the URL is swapped, not kept.
  const legacy = isLocalCreationSession(sessionId);
  // The board has a server behind it when someone is in a workspace: the same board either way,
  // opened from this device first. Decided once the stored session has been read.
  const inWorkspace = isAuthenticated && hasTenant;
  const persistence = inWorkspace ? 'server' : 'local';
  const canvas = useOptionalActiveCanvas();
  const focusId = searchParams.get('focus');
  const [opening] = useState(nextOpening);
  const focusRequest = focusId ? opening : undefined;
  const shareOpen = searchParams.get('share') === '1';
  const surface = entrySurface(searchParams) ?? workspaceViewDefinition(canvasLensDefinition(lens).initialView).surface;
  const starter = searchParams.get('surface') === 'app' && searchParams.get('starter') === 'designer' ? 'designer' : undefined;
  const requestedReading = searchParams.get('reading');
  const reading = surface === 'app' && isWorkspaceReading(requestedReading) ? requestedReading : undefined;
  const prompt = searchParams.get('prompt');
  const present = searchParams.get('present') === '1';
  const modelComparisonIds = useMemo(() => readModelComparison(searchParams), [searchParams]);

  useEffect(() => {
    if (legacy) router.replace(canvasLensSessionPath(lens, legacyBoardId(sessionId), new URLSearchParams(searchParams)));
  }, [legacy, lens, router, searchParams, sessionId]);

  // THE ROUTE NO LONGER OWNS THE BOARD. It says which board belongs on the stage
  // and the shell keeps that board mounted, so opening a page (or coming back)
  // does not tear down the canvas, its in-flight Brain turn, or the presence
  // poll.
  //
  // There is no longer a second path. The anonymous board used to render itself
  // here because the marketing shell had no stage; it now gets the same operator
  // shell a signed-in board does, so the ONE stage hosts every canvas and this
  // route only ever registers. Registration waits for the stored session: until
  // it is read, `isAuthenticated` is false for everyone and the board would open
  // as a guest's and then be torn down and reopened as the workspace's.
  const registerCanvas = canvas?.open;
  useEffect(() => {
    if (!registerCanvas || !authReady || legacy) return;
    registerCanvas({ sessionId, persistence, focusId, focusRequest, shareOpen, lens, surface, starter, reading, prompt, present, modelComparisonIds });
  }, [authReady, focusId, focusRequest, legacy, lens, modelComparisonIds, persistence, present, prompt, reading, registerCanvas, sessionId, shareOpen, starter, surface]);

  // A board closed while its address is open leaves the whole World there, to act in: its own page, as on `/create`. A project or
  // workspace switch (`close`) goes where it goes itself.
  const wasOpen = useRef<string | null>(null);
  const openId = canvas?.active?.sessionId, closedId = canvas?.closedBoard;
  useEffect(() => {
    if (openId === sessionId) { wasOpen.current = sessionId; return; }
    if (closedId !== sessionId || wasOpen.current !== sessionId) return;
    wasOpen.current = null;
    router.replace(CANVAS_ROUTE);
  }, [closedId, openId, router, sessionId]);

  // Binding a board built before sign-in to the workspace lives in `lib/pendingWork` — this route and
  // the shell-level <ResumeWorkBridge> both call the same coalesced function, so whichever gets there
  // first does the work and the other joins its promise. It is not an HTTP claim: the board's records
  // are re-snapshotted to the workspace in one transaction and the sync driver sends them. The board
  // keeps its id, so there is no URL to swap; a no-op for a board that is already bound.
  useEffect(() => {
    if (legacy || !inWorkspace || boundFor.current === sessionId) return;
    boundFor.current = sessionId;
    void bindLocalBoard(sessionId).catch((error: unknown) => {
      boundFor.current = null;
      reportLocalFirstFailure('CreationSessionClient.bind', error);
      setClaimError(faultMessage(error, t('noticeClaimFailed')));
    });
  }, [inWorkspace, legacy, sessionId, t]);

  // A durable canvas the person is looking at IS "what I was working on" — the switcher and the shell
  // read this back so returning never depends on them remembering a name. It points at a board once
  // the SERVER has accepted it (the store has its mapping), never at one that is only on its way.
  const { planLimited } = useBoardSyncOutcome(sessionId, inWorkspace && !legacy, (acceptedId) => {
    rememberLastCanvas(acceptedId, document.title || acceptedId);
  });
  // The workspace refused this board for its plan: it stays on the device, and the upgrade path is offered from the receipt.
  const planError = useMemo(
    () => (planLimited && !planDismissed ? new PlanLimitError({ error: t('noticePlanLimitBoard'), code: BOARD_PLAN_LIMIT_CODE, upgradeRequired: true }) : null),
    [planDismissed, planLimited, t],
  );
  const dismissPlanWall = useCallback(() => setDismissedFor(sessionId), [sessionId]);
  const { show: showPlanLimit } = usePlanLimitWall({ onClose: dismissPlanWall });
  useEffect(() => { if (planError) showPlanLimit(planError); }, [planError, showPlanLimit]);
  const { issues: mediaIssues, retry: retryMedia } = useBoardMediaIssues(sessionId, !legacy);

  return <>
    {/* Two writers touching the same object is a card in the Brain conversation (`BoardConflictsCard`), not a notice here. */}
    <div style={{ position: 'fixed', zIndex: 60, top: 76, right: 12, maxWidth: 'calc(100vw - 24px)', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, pointerEvents: 'none' }}>
      <div style={{ pointerEvents: 'auto' }}><BoardMediaIssues issues={mediaIssues} retry={retryMedia} /></div>
    </div>
    {/* Theme tokens, not literals: this rides on the guest→sign-in path, which
        renders in whichever theme the visitor arrived from. */}
    {claimError && <div role="alert" style={{ position: 'fixed', zIndex: 100, top: 76, left: '50%', transform: 'translateX(-50%)', maxWidth: 'calc(100vw - 32px)', padding: '10px 14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', background: 'var(--bg-elevated)', color: 'var(--error)', boxShadow: '0 6px 22px var(--shadow-coral-soft)' }}>{claimError}</div>}
  </>;
}
