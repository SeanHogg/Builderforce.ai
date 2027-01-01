/** The session's files, the walkthrough stops, and downloading a file. */
import { useCallback, useInsertionEffect, useMemo, useRef } from 'react';
import { type CanvasFile, canvasFiles } from '@/lib/canvasDocuments';
import { canvasWalkthroughStops } from '@/lib/canvasWalkthrough';
import type { CanvasWalkthroughHandle } from '../CanvasWalkthrough';
import { navigableArtifactUrl } from '@/lib/creationDeliverables';
import { type CanvasExportAction, defaultExportAction } from '@/lib/canvasExports';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useRevealOnGround } from './useRevealOnGround';
import { useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasPanelsSlice, useCanvasRefsSlice, useCanvasSelection } from '../canvasBoardSlices';

/** The board, the reveal ref and the inspector door are read from context; carried is the export seam (`exportArtifact`, a sibling hook's result). */
export function useCanvasFiles({ exportArtifact }: { exportArtifact: (nodeId: string, action: CanvasExportAction) => Promise<string> }) {
  const { revealObjectRef } = useCanvasRefsSlice();
  const { setInspectorFocus } = useCanvasPanelsSlice();
  const { t } = useCanvasI18nSlice();
  const { nodes, edges } = useCanvasGraph();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const revealOnGround = useRevealOnGround();
  const { clearOpenPanel } = useSessionDockSlice();
  /** Every file this session holds, derived from the objects themselves so a new
   * document, deck, diagram, or sheet appears in the library the moment Brain
   * authors it — no separate registration step to forget. */
  const sessionFiles = useMemo(() => canvasFiles(nodes), [nodes]);

  /**
   * Put the reader in front of one object, from wherever they are: selected, its settings closed, any panel over the ground out of
   * the way, and the object in view where it stands. A surface open over the World is left, or nothing visible would change.
   */
  const revealObject = useCallback((nodeId: string) => {
    clearOpenPanel();
    setInspectorFocus(null);
    setSelectedId(nodeId);
    setSelectedIds([nodeId]);
    revealOnGround(nodeId);
  }, [clearOpenPanel, revealOnGround, setInspectorFocus, setSelectedId, setSelectedIds]);
  // Mirrored after commit (the `useLatestRef` timing); only handlers read it.
  useInsertionEffect(() => { revealObjectRef.current = revealObject; });

  /**
   * WHAT THIS BOARD IS, as a walk. Derived from the board's own objects and
   * connections by `canvasWalkthroughStops` — one stop per kind, in dependency
   * order — so the running order is never a hand-maintained list that a new
   * object kind quietly falls out of.
   *
   * Memoised on the board: it is otherwise recomputed on every object edit, and
   * the grouping walks the graph. An empty result means there is nothing worth
   * walking, and that one fact answers BOTH whether the offer appears and whether
   * the command bar draws the button — see the `walkthrough` handler.
   */
  const walkthroughStops = useMemo(
    () => canvasWalkthroughStops(nodes, edges.map((edge) => ({ source: edge.source, target: edge.target }))),
    [edges, nodes],
  );
  const walkthroughRef = useRef<CanvasWalkthroughHandle>(null);

  /** A file the library offers: a delivered artifact opens, an authored object
   * exports through the path above. */
  const downloadCanvasFile = useCallback((file: CanvasFile) => {
    if (file.url) {
      const navigable = navigableArtifactUrl(file.url);
      const anchor = document.createElement('a');
      anchor.href = navigable;
      anchor.download = file.name;
      anchor.click();
      if (navigable !== file.url) window.setTimeout(() => URL.revokeObjectURL(navigable), 60_000);
      setNotice(t('downloadReady'));
      return;
    }
    const target = nodes.find((node) => node.id === file.nodeId);
    if (target) void exportArtifact(file.nodeId, defaultExportAction(target.data.kind)).then(setNotice);
  }, [exportArtifact, nodes, setNotice, t]);
  return { revealObject, walkthroughRef, walkthroughStops, sessionFiles, downloadCanvasFile };
}
