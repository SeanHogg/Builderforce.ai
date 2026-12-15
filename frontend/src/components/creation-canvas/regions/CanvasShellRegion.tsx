import type { ReactNode } from 'react';
import { CanvasProviders } from '../CanvasProviders';
import { CanvasTours } from '../chrome/CanvasTours';
import { WorldHeaderToolsProvider } from '../chrome/worldHeaderTools';
import { CanvasShell } from '../stage/CanvasShell';
import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';

/**
 * The frame every other region sits in: the context providers the chrome and panels read, the shell (phase bar, fullscreen,
 * Brain-dock reservation) and the lens's guided tours. It places `children` and decides nothing about them.
 */
export function CanvasShellRegion({ children }: { children: ReactNode }) {
  const { surface } = useCanvasSurfaceSlice();
  const { lensDef } = useCanvasLensScope();
  const brain = useCanvasActionGroup('brain');
  const files = useCanvasActionGroup('files');
  const interaction = useCanvasActionGroup('interaction');
  const turns = useCanvasActionGroup('turns');
  const diagnostics = useCanvasActionGroup('diagnostics');
  return (
    <CanvasProviders surface={surface} runner={files.runCardActOnObject} boardBridge={brain.boardBridge} spacePresence={brain.spacePresence} diagnostics={diagnostics.buildDiagnostics} openBrainDock={interaction.openBrainDock} startCanvasTurn={turns.startCanvasTurn}>
      <CanvasShell>
        <WorldHeaderToolsProvider>{children}</WorldHeaderToolsProvider>
        {lensDef.tours && <CanvasTours />}
      </CanvasShell>
    </CanvasProviders>
  );
}
