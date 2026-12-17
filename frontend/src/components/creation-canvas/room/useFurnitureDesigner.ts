import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ROOM_FURNITURE_SPECS, ROOM_ROTATE_STEP, addRoomFurniture, moveRoomFurniture, removeRoomFurniture, turnRoomFurniture, updateRoomFurniture,
  type CanvasRoomDesign, type RoomFurniture, type RoomFurnitureKind, type RoomFurnitureModel,
} from '@builderforce/creation-canvas-contract';
import { useRoomDragPreview } from '@builderforce/stage3d';
import { designKeyAction } from '@builderforce/stage3d/pure';
import { isTypingTarget } from '@/lib/keyboardTarget';
import type { RoomSpot } from '@/lib/canvas/roomSpots';
import type { FurnitureDragPort } from './FurnitureGrip';

/** What the room's furniture layer needs from the designer: which piece is picked, and what a drag does. */
export interface FurnitureDesigning extends FurnitureDragPort {
  selectedId: string | null;
}

export interface FurnitureDesigner {
  /** What to draw: the design, or the drag in flight over it. */
  shown: CanvasRoomDesign;
  selected: RoomFurniture | null;
  select: (id: string | null) => void;
  /** Its selection goes to `RoomFurnitureLayer`; its drag callbacks to `FurnitureDragProvider`. */
  designing: FurnitureDesigning;
  add: (kind: RoomFurnitureKind, extra?: { imageUrl?: string; model?: RoomFurnitureModel }) => void;
  patchSelected: (patch: Partial<Omit<RoomFurniture, 'id' | 'kind'>>) => void;
  rotateSelected: (delta: number) => void;
  removeSelected: () => void;
}

/**
 * THE DESIGNER'S HANDS — selecting, dragging, adding, turning and removing furniture.
 *
 * ── WHY A DRAG IS A PREVIEW UNTIL IT IS PUT DOWN ─────────────────────────────
 * A drag reports sixty points a second. Written straight to the board, each one
 * would be an autosave, an undo step and a relay ping to every collaborator — a
 * sofa dragged across the room becoming three hundred edits. So a drag moves a
 * PREVIEW here, and only putting the piece down writes the design, once.
 *
 * Every rule about where a piece may be is the contract's (`moveRoomFurniture`,
 * `addRoomFurniture`), so the designer, Brain and the tests cannot disagree about
 * whether a screen belongs on the floor.
 */
export function useFurnitureDesigner(design: CanvasRoomDesign, commit: (next: CanvasRoomDesign) => void, enabled: boolean, { listenForKeys = true } = {}): FurnitureDesigner {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The ONE drag preview (shared with the Agent World's HQ room): the put-down commits what was DRAWN, once.
  const { shown, current, latest, show, begin, end } = useRoomDragPreview(design, enabled);

  // Outside the designer nothing is selected and nothing is in flight. Derived from
  // `enabled` rather than cleared by an effect, so no render draws a stale pick.
  const activeId = enabled ? selectedId : null;
  const selected = useMemo(() => shown.furniture.find((item) => item.id === activeId) ?? null, [shown, activeId]);

  const designing = useMemo<FurnitureDesigning>(() => ({
    selectedId: activeId,
    onMove: (id: string, spot: RoomSpot) => show(moveRoomFurniture(current(), id, spot.x, spot.z)),
    onGrip: (id: string, gripped: boolean) => {
      if (gripped) { begin(); setSelectedId(id); return; }
      end(commit);
    },
  }), [activeId, commit, show, current, begin, end]);

  const add = useCallback((kind: RoomFurnitureKind, extra: { imageUrl?: string; model?: RoomFurnitureModel } = {}) => {
    const base = latest();
    const { design: withPiece, furniture } = addRoomFurniture(base, { kind, ...extra });
    // Put it down through the placement rule: a wall piece goes onto the back wall,
    // a floor piece in front of the table where the reader can see it arrive.
    const spec = ROOM_FURNITURE_SPECS[kind];
    const z = spec.wallMounted ? -base.floor.depth / 2 : Math.min(2, base.floor.depth / 2 - 1);
    commit(moveRoomFurniture(withPiece, furniture.id, 0, z));
    setSelectedId(furniture.id);
  }, [commit, latest]);

  const patchSelected = useCallback((patch: Partial<Omit<RoomFurniture, 'id' | 'kind'>>) => {
    if (activeId) commit(updateRoomFurniture(latest(), activeId, patch));
  }, [activeId, commit, latest]);

  const rotateSelected = useCallback((delta: number) => {
    if (!activeId) return;
    const next = turnRoomFurniture(latest(), activeId, delta);
    if (next !== latest()) commit(next);
  }, [activeId, commit, latest]);

  const removeSelected = useCallback(() => {
    if (!activeId) return;
    commit(removeRoomFurniture(latest(), activeId));
    setSelectedId(null);
  }, [activeId, commit, latest]);

  // Delete removes and R turns the selected piece — the ONE designer key rule the Agent
  // World's Design mode uses too (`designKeyAction`). Never while somebody is typing into a field.
  useEffect(() => {
    if (!listenForKeys || !activeId) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const action = designKeyAction(event.key, event.shiftKey, event.code);
      if (action === 'remove') { event.preventDefault(); removeSelected(); }
      else if (action) rotateSelected(action === 'turnLeft' ? -ROOM_ROTATE_STEP : ROOM_ROTATE_STEP);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listenForKeys, activeId, removeSelected, rotateSelected]);

  return { shown, selected, select: setSelectedId, designing, add, patchSelected, rotateSelected, removeSelected };
}
