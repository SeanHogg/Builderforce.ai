'use client';

import { CANVAS_LIBRARY_PATH, canvasSessionPath } from '@/lib/canvas/canvasHost';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import { startGuestCreationSession } from '@/lib/guestPromptCapture';
import { leaveForBoard } from '@/lib/canvas/leaveForBoard';
import { startCreationSession } from '@/lib/canvas/startCreationSession';
import { usePlanLimitWall } from '@/components/usePlanLimitWall';
import { getActiveGuestRoom } from '@/lib/guestRoomApi';
import { GuestRoomJoinCard } from '@/components/guest/GuestRoomJoinCard';
import { modelComparisonCanvasHref, readModelComparison } from '@/lib/modelComparisonRequest';
import { CANVAS_PROMPT_MAX } from '@/lib/canvasIntent';
import { projectTypeById, type ProjectTypeEntry } from '@builderforce/ide-templates/project-types';
import { startMovieStarter } from '@/lib/canvas/startMovieStarter';
import { modelStudioStarterHref, modelStudioStarterProject } from '@/lib/canvas/startModelStudioStarter';
import { WebModelStudio } from '@/components/model-studio/WebModelStudio';
import { isModelStudioTab, type ModelStudioTab } from '@builderforce/model-studio';
import { canvasKitById, startAppKit } from '@/lib/canvas/startAppKit';
import { reportStudioFailure } from '@/lib/pendingWork';

/**
 * "Make me a canvas" — and, with `?room=`, the landing point for a SHARED free
 * canvas invite.
 *
 * An invitee arriving on a room link has no session of their own yet, so they
 * join the room first and are then routed onto a fresh local canvas, which
 * hydrates its board from that room. The board lives in the room; the session id
 * stays per-browser, which is what keeps this from needing a second id scheme.
 */
export default function NewCreationSessionPage() {
  const t = useTranslations('creationCanvas');
  const projectTypeText = useTranslations();
  const router = useRouter();
  const { authReady, isAuthenticated, hasTenant } = useAuth();
  const started = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [message, setMessage] = useState('');
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [initialPrompt, setInitialPrompt] = useState('');
  const [modelComparisonIds, setModelComparisonIds] = useState<string[]>([]);
  const [checkedInvite, setCheckedInvite] = useState(false);
  const leaveForLibrary = useCallback(() => router.replace(CANVAS_LIBRARY_PATH), [router]);
  const { report: reportPlanLimit } = usePlanLimitWall({ onClose: leaveForLibrary });
  const [starter, setStarter] = useState<ProjectTypeEntry>();
  const [kit, setKit] = useState<ReturnType<typeof canvasKitById>>();
  const [projectId, setProjectId] = useState<number>();
  const [studio, setStudio] = useState<{ projectId: number; tab: ModelStudioTab }>();

  /** The Model Studio works on a workspace project, so without a workspace the page says that instead. */
  const needsWorkspace = authReady && !hasTenant && starter?.canvasStarter?.kind === 'modelStudio';

  // Read the invite BEFORE deciding what this page is: a room link must not be
  // consumed by the ordinary "create a canvas and redirect" path below.
  useEffect(() => {
    let code: string | null = null;
    try {
      const params = new URLSearchParams(window.location.search);
      code = params.get('room')?.trim() || null;
      // Blog and product CTAs can start a real generated canvas. Keep the prompt
      // through this redirect rather than leaving the learner on a blank board.
      // Same ceiling the LINK BUILDER clamps to (`lib/canvasIntent`). Two
      // numbers here would mean a URL whose tail is silently dropped, and a
      // truncated prompt reads as a complete instruction that happens to be wrong.
      setInitialPrompt(params.get('prompt')?.trim().slice(0, CANVAS_PROMPT_MAX) || '');
      setModelComparisonIds(readModelComparison(params));
      setStarter(projectTypeById(params.get('starter')));
      setKit(canvasKitById(params.get('kit')));
      const id = Number(params.get('projectId'));
      if (Number.isSafeInteger(id) && id > 0) setProjectId(id);
    } catch {
      code = null; // no URL access — fall through to the ordinary new-canvas path
    }
    // Already in this room (a reload, or a second visit) — straight to the board.
    setInviteCode(code && code !== getActiveGuestRoom() ? code : null);
    setCheckedInvite(true);
  }, []);

  useEffect(() => {
    // `authReady` is load-bearing here, not defensive: until the stored session
    // has been read off the device `isAuthenticated` is false for EVERYONE, and
    // acting on it would hand a signed-in builder a throwaway local guest board
    // instead of the server session their workspace expects.
    if (!authReady || !checkedInvite || inviteCode || needsWorkspace || started.current) return;
    started.current = true;
    setMessage(t('creatingCanvas'));
    // Not left, and still this page: the library lists the board that was kept. Never pulls back someone who moved on.
    const settled = (left: boolean) => { if (!left && mounted.current) leaveForLibrary(); };
    const starterFailed = (error: unknown) => {
      void reportStudioFailure('canvas.startStarter', error);
      setMessage(t('surface.app.start.failed'));
    };
    if (starter?.canvasStarter?.kind === 'video') {
      void leaveForBoard(startMovieStarter(projectTypeText(starter.labelKey), hasTenant ? projectId : undefined), ({ sessionId, videoId }) => router.replace(canvasSessionPath(sessionId, { surface: 'timeline', focus: videoId })))
        .then(settled, starterFailed);
      return;
    }
    // The AI project types open the ONE Model Studio on their tab, for a workspace project.
    const studioStarter = starter?.canvasStarter?.kind === 'modelStudio' ? starter.canvasStarter : undefined;
    if (starter && studioStarter) {
      const tab = isModelStudioTab(studioStarter.tab) ? studioStarter.tab : 'overview';
      void modelStudioStarterProject(starter, projectTypeText(starter.labelKey), projectId)
        .then((id) => {
          setMessage('');
          setStudio({ projectId: id, tab });
          if (id !== projectId) router.replace(modelStudioStarterHref(studioStarter, id));
        })
        .catch(starterFailed);
      return;
    }
    if (kit) {
      void leaveForBoard(startAppKit(kit), ({ sessionId, nodeId }) => router.replace(canvasSessionPath(sessionId, { surface: 'app', focus: nodeId })))
        .then(settled, starterFailed);
      return;
    }
    // THE one start-a-session use case (`lib/canvas/startCreationSession.ts`): the board is
    // created on this device first — in the workspace when there is one — and synced.
    void leaveForBoard(startCreationSession({ prompt: initialPrompt, isAuthenticated, hasTenant, surface: 'landing' }), ({ sessionId }) => router.replace(modelComparisonCanvasHref(sessionId, modelComparisonIds)))
      .then(settled, (error: unknown) => {
        // A plan limit can still be thrown by a caller's own check; the board's own refusal arrives as a receipt.
        reportPlanLimit(error);
        setMessage('');
      });
  }, [leaveForLibrary, reportPlanLimit, authReady, checkedInvite, hasTenant, initialPrompt, inviteCode, isAuthenticated, kit, modelComparisonIds, needsWorkspace, projectId, projectTypeText, router, starter, t]);

  if (inviteCode) {
    return (
      <main style={{ minHeight: '70vh', display: 'grid', placeItems: 'center' }}>
        <GuestRoomJoinCard
          code={inviteCode}
          blurb={t('sharedJoinBlurb')}
          onJoined={async () => { await leaveForBoard(startGuestCreationSession(''), (id) => router.replace(canvasSessionPath(id))); }}
        />
      </main>
    );
  }

  if (studio) {
    return (
      <main style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column' }}>
        <WebModelStudio projectId={studio.projectId} initialTab={studio.tab} />
      </main>
    );
  }

  return <main style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', color: 'var(--text-secondary)' }}>
    {needsWorkspace ? projectTypeText('modelStudioHost.noProject') : message}
  </main>;
}
