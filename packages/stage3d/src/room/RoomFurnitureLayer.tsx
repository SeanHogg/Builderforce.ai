/*
 * No `'use client'` — mounted only inside surfaces reached through a
 * `dynamic(..., { ssr: false })` import, since WebGL has no server-side render.
 */
import { useMemo, type ComponentType, type ReactNode } from 'react';
import { visibleRoomFurniture, type CanvasRoomDesign, type RoomFurniture } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from './roomSeating';
import { RoomFurnitureMesh, type RenderFurnitureModel } from './RoomFurnitureMesh';

/**
 * EVERY PIECE OF FURNITURE IN THE ROOM — and, while designing, the grip on each one.
 *
 * Outside the designer a piece is scenery. Inside it, every pointer on a piece picks
 * it up (and selects it), exactly the gesture that moves the session and a creation:
 * one way to move a thing in the room, whatever the thing is. That gesture, and where
 * the piece lands, belong to the HOST's designer (it owns the board and its undo), so
 * this layer takes the grip as a component and wraps each piece in it — it draws, the
 * host decides what a drag means.
 */

export interface RoomPieceGripProps {
  itemId: string;
  children: ReactNode;
}

export interface RoomFurnitureDesigning {
  selectedId: string | null;
  /** Wraps a piece in the host's pick-up gesture. Must be a stable component. */
  Grip: ComponentType<RoomPieceGripProps>;
}

export interface RoomFurnitureLayerProps {
  design: CanvasRoomDesign;
  palette: RoomPalette;
  /** Absent: the furniture is scenery. */
  designing?: RoomFurnitureDesigning | undefined;
  /** How an uploaded model is drawn. Absent ⇒ its placeholder box. */
  renderModel?: RenderFurnitureModel | undefined;
}

function pieceKey(item: RoomFurniture): string {
  return item.id;
}

export function RoomFurnitureLayer({ design, palette, designing, renderModel }: RoomFurnitureLayerProps) {
  // Each piece where it really stands, its level and the pieces it is nested in counted; a hidden layer's are not drawn.
  const pieces = useMemo(() => visibleRoomFurniture(design), [design]);
  return (
    <>
      {pieces.map((item) => (designing
        ? (
          <designing.Grip key={pieceKey(item)} itemId={item.id}>
            <RoomFurnitureMesh item={item} palette={palette} selected={designing.selectedId === item.id} renderModel={renderModel} />
          </designing.Grip>
        )
        : <RoomFurnitureMesh key={pieceKey(item)} item={item} palette={palette} renderModel={renderModel} />))}
    </>
  );
}
