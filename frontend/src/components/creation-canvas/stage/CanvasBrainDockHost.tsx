import { BrainDock } from '../BrainDock';
import { PromptFloatingNote } from './PromptFloatingNote';
import { brainDockWidth } from '../brainDockPreferences';
import { useCanvasComposerRuntime } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasChatComposer, useCanvasChatConversation, useCanvasChatPlacement } from '../canvasChatContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';

/**
 * A surface that IS the conversation renders it full-bleed, so the edge panel stands down
 * there: drawing both would put the same live conversation on screen twice.
 *
 * It reads everything itself: whether the dock is drawn (it is open, and the surface is not the conversation), the
 * conversation, the prompt (when the reader has docked it into this panel), where it may be moved (`promptControlProps`, null while a lens forces where it sits;
 * `onDockPrompt`, null when it is not floating), the history opener and the stored preferences.
 */
export function CanvasBrainDockHost() {
  const { brainDockDrawn: drawn, promptInBrainPanel: promptInPanel, promptControlProps, promptMoves: { onDockPrompt } } = useCanvasChatPlacement();
  const { composer } = useCanvasChatComposer();
  const { conversation } = useCanvasChatConversation();
  const { openHistory } = useCanvasActionGroup('files');
  const { brainDock: preferences } = useSessionDockSlice();
  const { updateBrainDock } = useCanvasComposerRuntime();
  if (!drawn) return null;
  return <BrainDock
          // The prompt, when the reader has docked it — rendered as the panel's last row
          // rather than as a card parked under it. See `BrainDock`'s header.
          {...(promptInPanel
            ? { composer }
            : onDockPrompt ? { composer: <PromptFloatingNote onDock={onDockPrompt} /> } : {})}
          {...(promptControlProps ? { promptPlacement: promptControlProps } : {})}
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
