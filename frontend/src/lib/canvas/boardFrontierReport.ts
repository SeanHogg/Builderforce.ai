/**
 * REPORTING A BOARD'S FRONTIER — the arc stage (`boardFrontier` of its objects, the ONE
 * computation) told to the server so a device that does not hold the board still lists it under
 * the right stage.
 *
 * It is display-only and rides NOTHING versioned: not the board header, not the sync journal. It is
 * one fire-and-forget `PUT /api/creation-sessions/:id/frontier`, sent when the stage differs from
 * the last one this page knows for the board — on open, once the open has reconciled with the
 * server (the heal: a server-side write may have moved its objects) and whenever an edit moves it. Last writer wins.
 *
 * - Only a person whose CURRENT role can edit sends it (`canEdit` is read at send time).
 * - Offline it is simply skipped; the hook re-arms it when the browser comes back online, and the
 *   next open heals it too.
 * - A failure is reported ONCE per board and never retried: the stage is remembered as sent, so
 *   the next attempt is the next stage move or the next open.
 */

import { creationSessionsApi } from '@/lib/builderforceApi';
import { boardFrontier, type ReadinessNode } from '@/lib/canvasPhaseReadiness';
import type { CanvasPhase } from '@/lib/canvasPhases';
import { reportLocalFirstFailure, type LocalFirstFailureSink } from '@/lib/localFirst/reportLocalFirstFailure';

export interface BoardFrontierPorts {
  post(boardId: string, frontier: CanvasPhase): Promise<unknown>;
  isOnline(): boolean;
  report: LocalFirstFailureSink;
}

const DEFAULT_PORTS: BoardFrontierPorts = {
  post: (boardId, frontier) => creationSessionsApi.setFrontier(boardId, frontier),
  isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
  report: reportLocalFirstFailure,
};

export interface BoardFrontierReporter {
  /** The board was (re)opened: whatever this page sent before is not known to hold any more. */
  forget(boardId: string): void;
  /** Send the board's frontier when it differs from the last one known. Never throws, never waits. */
  report(boardId: string, nodes: readonly ReadinessNode[], canEdit: () => boolean): void;
}

export function createBoardFrontierReporter(ports: BoardFrontierPorts = DEFAULT_PORTS): BoardFrontierReporter {
  const known = new Map<string, CanvasPhase>();
  const failedOnce = new Set<string>();
  return {
    forget(boardId) {
      known.delete(boardId);
    },
    report(boardId, nodes, canEdit) {
      if (!canEdit()) return;
      const frontier = boardFrontier(nodes);
      if (known.get(boardId) === frontier) return;
      if (!ports.isOnline()) return;
      known.set(boardId, frontier);
      void ports.post(boardId, frontier).catch((error: unknown) => {
        if (failedOnce.has(boardId)) return;
        failedOnce.add(boardId);
        ports.report('boardFrontier.report', error);
      });
    },
  };
}

/** The page's reporter: one `known` map, so two surfaces on one board never send the same stage twice. */
export const boardFrontierReporter = createBoardFrontierReporter();
