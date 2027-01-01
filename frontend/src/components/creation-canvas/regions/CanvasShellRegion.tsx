import { useMemo, type ReactNode } from 'react';
import { CanvasProviders } from '../CanvasProviders';
import { CanvasTours } from '../chrome/CanvasTours';
import { WorldHeaderToolsProvider } from '../chrome/worldHeaderTools';
import { CanvasShell } from '../stage/CanvasShell';
import { DiagramDrawingStage } from '../stage/DiagramDrawingStage';
import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';

/**
 * The frame every other region sits in: the context providers the chrome and panels read, the shell (phase bar, fullscreen,
 * Brain-dock reservation) and the lens's guided tours. It places `children` and decides nothing about them.
 */
export function CanvasShellRegion({ children }: { children: ReactNode }) {
  const { surface } = useCanvasSurfaceSlice();
  const { lensDef } = useCanvasLensScope();
  const inHostWorld = useHostWorldPorts() !== null;
  const brain = useCanvasActionGroup('brain');
  const files = useCanvasActionGroup('files');
  const interaction = useCanvasActionGroup('interaction');
  const turns = useCanvasActionGroup('turns');
  const { buildDiagnostics, copyDiagnostics } = useCanvasActionGroup('diagnostics');
  // ONE identity while the two callbacks hold still, so the report's readers are not re-rendered with the group's other fields.
  const diagnostics = useMemo(() => ({ buildDiagnostics, copyDiagnostics }), [buildDiagnostics, copyDiagnostics]);
  return (
    <CanvasProviders surface={surface} runner={files.runCardActOnObject} boardBridge={brain.boardBridge} spacePresence={brain.spacePresence} diagnostics={diagnostics} openBrainDock={interaction.openBrainDock} startCanvasTurn={turns.startCanvasTurn}>
      <CanvasShell>
        <WorldHeaderToolsProvider>{children}</WorldHeaderToolsProvider>
        {/* The tours show the canvas's own header and prompt, which a host that draws the World does not have. */}
        {lensDef.tours && !inHostWorld && <CanvasTours />}
        <DiagramDrawingStage />
      </CanvasShell>
    </CanvasProviders>
  );
}
