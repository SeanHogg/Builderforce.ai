import type { ReactNode } from 'react';
import { CanvasProviders } from '../CanvasProviders';
import { CanvasTours } from '../chrome/CanvasTours';
import { CanvasShell } from '../stage/CanvasShell';
import { useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasRuntime } from '../canvasRuntimeContext';
import { useCanvasActions } from '../canvasActionsContext';
import { useCanvasSites } from '../canvasSites';
import { useCanvasSessionFacts, useCanvasSessionState } from '../chrome/canvasSessionContext';

/**
 * The frame every other region sits in: the context providers the chrome and panels read, the shell (phase bar, fullscreen,
 * Brain-dock reservation) and the lens's guided tours. It places `children` and decides nothing about them.
 */
export function CanvasShellRegion({ children }: { children: ReactNode }) {
  const { hostSurfaces } = useCanvasHost();
  const { sessionId, persistence, lens } = useCanvasSessionFacts();
  const { shellRef, surface, setSurface, phase, setPhase, phaseReadiness, thinking } = useCanvasBoardState();
  const { fullscreen, brainDock } = useCanvasSessionState();
  const { publishSite } = useCanvasSites();
  const { lensDef, sectionTour, prepareTourStep, currentUserId, cardsEditable } = useCanvasRuntime();
  const { brain, files, interaction, intake, turns, diagnostics } = useCanvasActions();
  return (
    <CanvasProviders surface={surface} runner={files.runCardActOnObject} boardBridge={brain.boardBridge} spacePresence={brain.spacePresence} diagnostics={diagnostics.buildDiagnostics} openBrainDock={interaction.openBrainDock} startCanvasTurn={turns.startCanvasTurn}>
      <CanvasShell shellRef={shellRef} fullscreen={fullscreen} hosted={!!hostSurfaces} lens={lens} brainDockSide={brainDock.side} brainDockReserved={brain.brainDockReserved} phase={{ phase, setPhase, readiness: phaseReadiness, askBrain: turns.startCanvasTurn, publishApp: publishSite, appendAtCenter: cardsEditable ? intake.appendAtCenter : null, openSurface: setSurface }}>
        {children}
        {lensDef.tours && <CanvasTours
          tour={sectionTour} onStepChange={prepareTourStep} walkthroughRef={files.walkthroughRef} boardId={sessionId}
          audienceId={currentUserId || (persistence === 'local' ? 'guest' : null)} stops={files.walkthroughStops} busy={thinking} onReveal={files.revealObject}
        />}
      </CanvasShell>
    </CanvasProviders>
  );
}
