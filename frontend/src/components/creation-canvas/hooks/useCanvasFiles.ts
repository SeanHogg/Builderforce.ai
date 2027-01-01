/** The session's files, the walkthrough stops, and downloading a file. */
import { useCallback, useInsertionEffect, useMemo, useRef } from 'react';
import { type CanvasFile, canvasFiles } from '@/lib/canvasDocuments';
import { canvasWalkthroughStops } from '@/lib/canvasWalkthrough';
import type { CanvasWalkthroughHandle } from '../CanvasWalkthrough';
import { navigableArtifactUrl } from '@/lib/creationDeliverables';
import { type CanvasExportAction, defaultExportAction } from '@/lib/canvasExports';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useRevealCard } from './useRevealCard';
import { useRevealOnGround } from './useRevealOnGround';
import { useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasPanelsSlice, useCanvasRefsSlice, useCanvasSelection, useCanvasSurfaceSlice } from '../canvasBoardSlices';

/** The board, the reveal ref and the surface/inspector doors are read from context; carried are the export seam (`exportArtifact`, a sibling hook's result) and whether the World draws the destination board. */
export function useCanvasFiles({ exportArtifact, worldOnStage }: { exportArtifact: (nodeId: string, action: CanvasExportAction) => Promise<string>; worldOnStage: boolean }) {
  const { revealObjectRef } = useCanvasRefsSlice();
  const { setInspectorFocus } = useCanvasPanelsSlice();
  const { setSurface } = useCanvasSurfaceSlice();
  const { t } = useCanvasI18nSlice();
  const { nodes, edges } = useCanvasGraph();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { revealCard, endReveal } = useRevealCard();
  const revealOnGround = useRevealOnGround();
  const { clearOpenPanel } = useSessionDockSlice();
  /** Every file this session holds, derived from the objects themselves so a new
   * document, deck, diagram, or sheet appears in the library the moment Brain
   * authors it — no separate registration step to forget. */
  const sessionFiles = useMemo(() => canvasFiles(nodes), [nodes]);

  /**
   * Put the reader in front of one object, from wherever they are.
   *
   * Selecting a node, clearing the inspector and flying the viewport to it were three
   * calls spelled out inline by the Files library; the app surface's "open the card"
   * needs the identical four, plus the one the library did not need — HANDING THE BOARD
   * BACK. A surface that has taken the centre is the one place where selecting a node
   * changes nothing you can see, so "reveal" has to include leaving. On the World's
   * ground the object stands there itself, so that is where it is shown.
   */
  const revealObject = useCallback((nodeId: string) => {
    // In the World the board is drawn in the side panel, under any card or dock open there. Beside a flat board a dock covers nothing.
    if (worldOnStage) clearOpenPanel();
    setInspectorFocus(null);
    setSelectedId(nodeId);
    setSelectedIds([nodeId]);
    if (revealOnGround(nodeId)) return;
    setSurface('graph');
    revealCard(nodeId);
  }, [clearOpenPanel, revealCard, revealOnGround, worldOnStage, setInspectorFocus, setSelectedId, setSelectedIds, setSurface]);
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
  return { worldOnStage, revealObject, endReveal, walkthroughRef, walkthroughStops, sessionFiles, downloadCanvasFile };
}
