import { BrainDock } from '../BrainDock';
import { brainDockWidth } from '../brainDockPreferences';
import { useCanvasComposerRuntime } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasChatComposer, useCanvasChatConversation, useCanvasChatPlacement } from '../canvasChatContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';

/** Chat as a full surface owns the composer itself. */
export function CanvasBrainDockHost() {
  const { brainDockDrawn: drawn } = useCanvasChatPlacement();
  const { composer } = useCanvasChatComposer();
  const { conversation } = useCanvasChatConversation();
  const { openHistory } = useCanvasActionGroup('files');
  const { brainDock: preferences } = useSessionDockSlice();
  const { updateBrainDock } = useCanvasComposerRuntime();
  if (!drawn) return null;
  return <BrainDock
          composer={composer}
          onHistory={openHistory}
          side={preferences.side}
          size={preferences.size}
          width={brainDockWidth(preferences)}
          onSideChange={(side) => updateBrainDock({ side })}
          // Switching preset clears a stale drag width, so "expand" always expands.
          onSizeChange={(size) => updateBrainDock({ size, width: null })}
          onWidthChange={(width, commit) => updateBrainDock({ width }, commit)}
          onClose={() => updateBrainDock({ open: false })}
          {...conversation}
        />;
}
