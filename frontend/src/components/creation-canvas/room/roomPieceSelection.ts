import { createContext, createElement, useContext, useState, type ReactNode } from 'react';
import type { RoomPieceSelection } from '@builderforce/knowledge-graph-view/room-designer';

export type { RoomPieceSelection };

/**
 * THE ONE PICKED PIECE (the mockup's `ui.piece`): which piece of furniture the World's Design mode and its Room design tab are
 * working on. The World (`BoardAgentWorld`) owns it and hands it to the stage (`WorldRoom.picked` / `onPick`) and, through this
 * context, to the tab, so a piece picked in the world shows in the tab's Selected section and one the tab adds is picked in the
 * world. Outside a provider (a tab rendered on its own) the reader keeps its own. Its shape is the ONE Room designer's.
 */

const SharedPiece = createContext<RoomPieceSelection | null>(null);

export function RoomPieceSelectionProvider({ value, children }: { value: RoomPieceSelection; children?: ReactNode }) {
  return createElement(SharedPiece.Provider, { value }, children);
}

/** The provider's picked piece, or this reader's own when there is no provider. */
export function useRoomPieceSelection(): RoomPieceSelection {
  const shared = useContext(SharedPiece);
  const [id, select] = useState<string | null>(null);
  return shared ?? { id, select };
}
