import { createContext, createElement, useContext, useState, type ReactNode } from 'react';
import type { RoomPieceSelection, RoomSurroundings } from '@builderforce/knowledge-graph-view/room-designer';

export type { RoomPieceSelection };

/**
 * THE ONE PICKED PIECE (the mockup's `ui.piece`): which piece of furniture the World's Design mode and its Room design tab are
 * working on. The World (`useBoardWorldRoom`) owns it and hands it to the stage (`WorldRoom.picked` / `onPick`) and, through this
 * context, to the tab, so a piece picked in the world shows in the tab's Selected section and one the tab adds is picked in the
 * world. Outside a provider (a tab rendered on its own) the reader keeps its own. Its shape is the ONE Room designer's.
 */

const SharedPiece = createContext<RoomPieceSelection | null>(null);
const Surroundings = createContext<RoomSurroundings | undefined>(undefined);

export function RoomPieceSelectionProvider({ value, surroundings, children }: {
  value: RoomPieceSelection;
  /** What the World draws around the office. */
  surroundings?: RoomSurroundings;
  children?: ReactNode;
}) {
  return createElement(SharedPiece.Provider, { value }, createElement(Surroundings.Provider, { value: surroundings }, children));
}

/** The provider's picked piece, or this reader's own when there is no provider. */
export function useRoomPieceSelection(): RoomPieceSelection {
  const shared = useContext(SharedPiece);
  const [id, select] = useState<string | null>(null);
  return shared ?? { id, select };
}

/** What stands around the office, for an export of the whole World. Undefined outside a World. */
export const useRoomSurroundings = (): RoomSurroundings | undefined => useContext(Surroundings);
