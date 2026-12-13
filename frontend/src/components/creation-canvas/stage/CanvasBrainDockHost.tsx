import { BrainDock } from '../BrainDock';
import { PromptFloatingNote } from './PromptFloatingNote';
import { brainDockWidth } from '../brainDockPreferences';
import { useCanvasComposerRuntime } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasChatComposer, useCanvasChatConversation, useCanvasChatPlacement } from '../canvasChatContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';

/**
 * Docked ONLY. An inline Brain renders inside its Object on the graph, and a
 * surface that IS the conversation renders it full-bleed, so rendering the edge
 * panel alongside either would put the same live conversation on screen twice —
 * the duplicate this placement model exists to prevent.
 *
 * It reads everything itself: whether the dock is drawn (the placement in force, and the surface is not the conversation), the
 * conversation, the prompt (when the reader has docked it into this panel — `onUndockPrompt` is null while a lens forces where it sits,
 * `onDockPrompt` null when it is not floating or cannot be moved), the history opener, the placement and the stored preferences.
 */
export function CanvasBrainDockHost() {
  const { brainDockDrawn: drawn, promptInBrainPanel: promptInPanel, promptMoves: { onUndockPrompt, onDockPrompt } } = useCanvasChatPlacement();
  const { composer } = useCanvasChatComposer();
  const { conversation } = useCanvasChatConversation();
  const { openHistory } = useCanvasActionGroup('files');
  const { brainPlacement: mode } = useCanvasActionGroup('brain');
  const { brainDock: preferences } = useSessionDockSlice();
  const { updateBrainDock } = useCanvasComposerRuntime();
  if (!drawn) return null;
  return <BrainDock
          // The prompt, when the reader has docked it — rendered as the panel's last row
          // rather than as a card parked under it. See `BrainDock`'s header.
          {...(promptInPanel
            ? { composer, ...(onUndockPrompt ? { onUndockPrompt } : {}) }
            : onDockPrompt ? { composer: <PromptFloatingNote onDock={onDockPrompt} /> } : {})}
          onHistory={openHistory}
          mode={mode}
          side={preferences.side}
          size={preferences.size}
          width={brainDockWidth(preferences)}
          onModeChange={(next) => updateBrainDock({ mode: next })}
          onSideChange={(side) => updateBrainDock({ side })}
          // Switching preset clears a stale drag width, so "expand" always expands.
          onSizeChange={(size) => updateBrainDock({ size, width: null })}
          onWidthChange={(width, commit) => updateBrainDock({ width }, commit)}
          onClose={() => updateBrainDock({ open: false })}
          {...conversation}
        />;
}
