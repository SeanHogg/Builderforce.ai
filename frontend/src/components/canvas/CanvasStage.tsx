import { CANVAS_LIBRARY_PATH } from '@/lib/canvas/canvasHost';
import { useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { CreationCanvas } from '@/components/creation-canvas/CreationCanvas';
import { TenantProjectSwitcher } from '@/components/TenantProjectSwitcher';
import { useAuth } from '@/lib/AuthContext';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import { useOptionalLiveSession } from '@/lib/live/LiveSessionContext';
import { useShownRoute } from '@/lib/canvas/worldAddress';
import { WorldSessionsProvider } from '@/lib/canvas/WorldSessionsContext';
import { isStageRoute, namesAnotherBoard } from '@/lib/workbenchPolicy';
import { lensChromeForRoute } from '@/lib/canvasLens';
import styles from './CanvasStage.module.css';

/**
 * The stage — the board, mounted ONCE and kept.
 *
 * Navigating to a docked page hides this rather than unmounting it, so the board
 * (and the Brain turn running on it, and the presence poll, and the unsaved
 * viewport) survives the trip. Hidden with `visibility` rather than `display`
 * deliberately: `display:none` collapses the element to zero size, and React Flow
 * would have to re-measure and re-fit the viewport on every return — the person
 * would come back to a board that had quietly moved.
 *
 * Switching boards also keeps both instances mounted. This is intentionally a
 * small board-instance cache rather than a keyless prop swap: CreationCanvas has
 * substantial board-local state, and preserving an instance per identity keeps
 * that state isolated without copying board A's save baseline into board B.
 */
export function CanvasStage() {
  const t = useTranslations('canvasStage');
  // A page opened from a board stands in that board's World, so the board is the screen on show and stays in use.
  const shown = useShownRoute();
  const router = useRouter();
  const { isAuthenticated, tenant } = useAuth();
  const canvas = useOptionalActiveCanvas();
  const scope = useOptionalProjectScope();
  const live = useOptionalLiveSession();

  const active = canvas?.active ?? null;
  const onStage = isStageRoute(shown);
  const showWorkspaceSwitcher = isAuthenticated && !!tenant && lensChromeForRoute(shown)?.topChrome;
  // Over the whole World, and behind a route that keeps the whole screen (the IDE, a single project), the board waits, mounted. So
  // does the last board while the one the address names is on its way, or it would be entered again for a moment.
  const visible = onStage && !(active && namesAnotherBoard(shown, active.sessionId));
  // Every board mounted here stands on the ground of the others' Worlds too, listed by the workspace or not.
  const opened = canvas?.opened;
  const here = useMemo(() => (opened ?? []).map((board) => board.sessionId), [opened]);

  // Presentation mode is shell state now, so leaving the board no longer ends the
  // presentation — but arriving at a board via `?present=1` still has to arm it.
  const present = active?.present ?? false;
  const setPresentMode = live?.setPresentMode;
  useEffect(() => {
    if (present && setPresentMode) setPresentMode(true);
  }, [present, setPresentMode]);

  if (!active) return null;

  // "Viewing outside the current project" — the chip the scope policy promises in
  // place of closing a board the person did not ask to put away.
  const currentProjectId = scope?.currentProjectId ?? null;
  const boardProjects = canvas?.projectIds ?? [];
  const outOfScope = currentProjectId != null
    && boardProjects.length > 0
    && !boardProjects.includes(currentProjectId);

  return (
    <div
      className={`stage-split__stage ${styles.stage}`}
      data-visible={visible ? 'true' : 'false'}
      // A board that is not the screen on show is neither seen nor reachable.
      aria-hidden={onStage ? undefined : 'true'}
      inert={onStage ? undefined : true}
    >
      {outOfScope && onStage && (
        <p className={styles.outOfScope} role="status">{t('outsideCurrentProject')}</p>
      )}
      <WorldSessionsProvider here={here} showing={visible ? active.sessionId : null}>
      {(opened ?? [active]).map((board) => {
        const selected = board.sessionId === active.sessionId && board.persistence === active.persistence;
        return (
          <div
            key={`${board.persistence}:${board.sessionId}`}
            className={styles.board}
            data-active={selected ? 'true' : 'false'}
            aria-hidden={selected ? undefined : 'true'}
            inert={selected ? undefined : true}
          >
            {/* Only the selected board, on a visible stage, runs its live loops
                (presence, Evermind refresh, standup status) — a kept board, or the
                last board held behind a full-screen route, is not being looked at. */}
            <BoardOnScreenProvider onScreen={selected && visible}>
              <CreationCanvas
                sessionId={board.sessionId}
                persistence={board.persistence}
                initialFocusId={board.focusId}
                focusRequest={board.focusRequest}
                initialShareOpen={board.shareOpen}
                lens={board.lens}
                initialSurface={board.surface ?? undefined}
                initialStarter={board.starter}
                initialReading={board.reading}
                initialPrompt={board.prompt}
                initialPresent={board.present}
                initialModelComparisonIds={board.modelComparisonIds}
                // Only the selected board answers a shell-level request — a
                // teammate joined from the footer must land on the board being
                // looked at, not on every cached instance behind it.
                stageActive={selected}
                workspaceSwitcher={selected && showWorkspaceSwitcher ? <TenantProjectSwitcher align="start" /> : undefined}
                // THE WAY OUT, on a phone. `/create/<id>` draws its own header at that
                // width (the shell's header stands down on a stage route), and its back
                // button goes to the canvas LIBRARY. It is a prop rather than a push
                // inside the canvas because an embedding host may have no library behind
                // it — the VS Code webview passes nothing and no button is drawn.
                onExitToLibrary={() => router.push(CANVAS_LIBRARY_PATH)}
              />
            </BoardOnScreenProvider>
          </div>
        );
      })}
      </WorldSessionsProvider>
    </div>
  );
}
