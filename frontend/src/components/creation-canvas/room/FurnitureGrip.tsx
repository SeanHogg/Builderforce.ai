/*
 * No `'use client'` — mounted only inside the room, which is reached through a
 * `dynamic(..., { ssr: false })` import, since WebGL has no server-side render.
 */
import { createContext, useContext, type ReactNode } from 'react';
import type { RoomPieceGripProps } from '@builderforce/stage3d';
import type { RoomSpot } from '@/lib/canvas/roomSpots';
import { useRoomItemDrag } from '../world3d/useRoomItemDrag';

/**
 * THE DESIGNER'S GRIP ON A PIECE OF FURNITURE.
 *
 * `RoomFurnitureLayer` (the shared stage) draws the furniture and wraps each piece in a
 * grip component the host supplies; the drag gesture and what a drag does belong to the
 * designer (`useFurnitureDesigner`), which is board editing and so stays here. The
 * designer's callbacks reach the grip through context, which keeps the grip a STABLE
 * component — a grip rebuilt each render would remount the piece being dragged.
 */
export interface FurnitureDragPort {
  /** A drag travelled to this floor point. */
  onMove: (id: string, spot: RoomSpot) => void;
  /** Picked up (`true`, which also selects it) or put down (`false`). */
  onGrip: (id: string, gripped: boolean) => void;
}

const FurnitureDragContext = createContext<FurnitureDragPort | null>(null);

export function FurnitureDragProvider({ port, children }: { port: FurnitureDragPort; children: ReactNode }) {
  return <FurnitureDragContext.Provider value={port}>{children}</FurnitureDragContext.Provider>;
}

/** Every pointer on the piece picks it up — the same gesture that moves the session and a creation. */
export function FurnitureGrip({ itemId, children }: RoomPieceGripProps) {
  const port = useContext(FurnitureDragContext);
  const drag = useRoomItemDrag(
    (spot) => port?.onMove(itemId, spot),
    (gripped) => port?.onGrip(itemId, gripped),
  );
  return <group {...drag}>{children}</group>;
}
