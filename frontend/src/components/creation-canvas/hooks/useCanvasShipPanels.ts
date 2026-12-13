/** The ship panels — game, publish and releases — and what the game panel is handed. Opening one is guarded here, in the canvas's own voice. */
import { useCallback, useMemo } from 'react';
import { canvasProjectId, connectedCanvasProjectNode } from '@/lib/canvasProjectRef';
import { gamePayloadFrom } from '@/lib/gameTargets';
import { useCanvasFocusSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

export function useCanvasShipPanels() {
  const { nodes, edges } = useCanvasGraph();
  const { setNotice } = useCanvasNoticeWriters();
  const { t } = useCanvasI18nSlice();
  const { gameShipFocus, setGameShipFocus, setPublishFocus, setReleaseFocus } = useCanvasFocusSlice();
  const { sessionId, persistence, requireAccount } = useCanvasSessionFacts();
  /**
   * Open the ship-to-device panel for a game object.
   *
   * Guarded here rather than inside the panel so the two things that make it
   * impossible are said in the canvas's own voice: a guest session has no
   * project to write files into, and a game with no connected project has
   * nowhere to publish to. The panel itself stays a pure view of a project.
   */
  const openGamePanel = useCallback((gameId: string) => {
    const target = nodes.find((node) => node.id === gameId && node.data.kind === 'game');
    if (!target) { setNotice(t('game.selectFirst')); return; }
    if (persistence !== 'server') {
      requireAccount('publish', t('game.accountTitle'), t('game.accountBody'));
      return;
    }
    setGameShipFocus(gameId);
  }, [nodes, persistence, requireAccount, setGameShipFocus, setNotice, t]);

  /**
   * Open the sell-it panel for one object, or for the whole board.
   *
   * Guarded here for the same reason `openGamePanel` is: a guest session has
   * nothing on a server to publish FROM, and the honest place to say so is the
   * canvas rather than a panel that would open onto an error. The panel itself
   * stays a pure view of a saved session.
   */
  const openPublishPanel = useCallback((nodeId?: string) => {
    if (persistence !== 'server' || !sessionId) {
      requireAccount('publish', t('publish.accountTitle'), t('publish.accountBody'));
      return;
    }
    setPublishFocus(nodeId ?? '');
  }, [persistence, requireAccount, sessionId, setPublishFocus, t]);

  /**
   * Build → Stage → Live for one card.
   *
   * Gated on the same account requirement as publishing, and for the same reason:
   * a release is a snapshot in the object registry, and a board saved only to this
   * device has nowhere to keep one.
   */
  const openReleasesPanel = useCallback((nodeId?: string) => {
    if (persistence !== 'server' || !sessionId) {
      requireAccount('publish', t('publish.accountTitle'), t('publish.accountBody'));
      return;
    }
    setReleaseFocus(nodeId ?? '');
  }, [persistence, requireAccount, sessionId, setReleaseFocus, t]);

  /** The project a game ships into, and the game as it stands right now. */
  const gamePanelTarget = useMemo(() => {
    const target = gameShipFocus ? nodes.find((node) => node.id === gameShipFocus) : null;
    if (!target) return null;
    const connectedProject = connectedCanvasProjectNode(nodes, edges, target.id);
    return {
      projectId: connectedProject ? canvasProjectId(connectedProject.data) : null,
      game: gamePayloadFrom(target.data),
    };
  }, [edges, gameShipFocus, nodes]);

  return { openGamePanel, openPublishPanel, openReleasesPanel, gamePanelTarget };
}
