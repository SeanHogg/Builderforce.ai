/**
 * THE BOARD'S ROOM IN THE WORLD: the HQ the World draws is the active room object's design, written through the Room designer's one
 * writer. The World host reads it once (`useBoardWorldRoom`) and hands the same reading to the Room design tab it renders
 * (`BoardWorldRoomProvider`): the design, the one picked piece, where a person is in the building, and what stands around it.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { holdsPrivateData } from '@builderforce/creation-canvas-contract';
import { refusalText, useRoomView, type AgentWorldRow, type HostRoom, type RoomSurroundings } from '@builderforce/knowledge-graph-view';
import { readCanvasMediaBytes } from '@/lib/canvasMediaStore';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { RoomDesignProvider, useRoomDesign, type RoomDesignState } from './useRoomDesign';
import { RoomPieceSelectionProvider, type RoomPieceSelection } from './roomPieceSelection';
import { useWebRoomLabels } from './useWebRoomLabels';
import type { WorldAround } from './useWorldAround';

type BoardNode = { id: string; data: object };

/** The places of objects that hold confidential or restricted data: an exported file does not carry their names. */
export function privatePlaceIds(nodes: readonly BoardNode[]): ReadonlySet<string> {
  return new Set(nodes.filter(({ data }) => holdsPrivateData(data)).map(({ id }) => objectPlaceId(id)));
}

export interface BoardWorldRoom {
  state: RoomDesignState;
  /** The World's half: the stage draws it and moves its pieces. */
  room: HostRoom;
  /** The tab's half: the same picked piece and the same place in the building. */
  selection: RoomPieceSelection;
}

export function useBoardWorldRoom(): BoardWorldRoom {
  const state = useRoomDesign();
  const labels = useWebRoomLabels();
  // The ONE picked piece (the mockup's `ui.piece`): the stage's Design mode and the Room design tab work on the same piece.
  const [picked, select] = useState<string | null>(null);
  const { design, editable, change } = state;
  const view = useRoomView(design);
  const room = useMemo<HostRoom>(() => ({
    design,
    ...(editable && { onChange: change }),
    pieceName: (piece) => labels.kind[piece.kind],
    picked,
    onPick: select,
    readModel: readCanvasMediaBytes,
    modelProblem: (error) => refusalText(error, labels),
    view,
  }), [design, editable, change, labels, picked, view]);
  const selection = useMemo<RoomPieceSelection>(() => ({ id: picked, select, view }), [picked, view]);
  return useMemo(() => ({ state, room, selection }), [state, room, selection]);
}

export function BoardWorldRoomProvider({ value, places, nodes, around, children }: {
  value: BoardWorldRoom;
  places: readonly AgentWorldRow[];
  nodes: readonly BoardNode[];
  /** The World this board stands in (`useWorldAround`); absent ⇒ its own places are all there is. */
  around?: WorldAround;
  children?: ReactNode;
}) {
  const surroundings = useMemo<RoomSurroundings>(() => ({ ...around, places, privateIds: privatePlaceIds(nodes) }), [around, places, nodes]);
  return (
    <RoomDesignProvider value={value.state}>
      <RoomPieceSelectionProvider value={value.selection} surroundings={surroundings}>{children}</RoomPieceSelectionProvider>
    </RoomDesignProvider>
  );
}
