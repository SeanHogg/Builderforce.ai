import { createContext, createElement, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  defaultCanvasRoomDesign, isRoomDesignReadOnly, isRoomLayoutId, roomLayoutDesign,
  type CanvasRoomDesign, type RoomLayoutId,
} from '@builderforce/creation-canvas-contract';
import type { RoomDesignerRooms } from '@builderforce/knowledge-graph-view/room-designer';
import { activeRoomDesign, chosenAfter, roomDesignObjectsOf, roomObjectFields, type RoomDesignObject } from '@/lib/canvas/roomDesigns';
import { useCanvasBoardBridge } from '../canvasBoardBridge';
import { useLatestRef } from '../hooks/useLatestRef';

/** The standup room (the design's furnished plaza room, M:1465-1474), built once: every session with no `room` object meets in it. */
const STANDUP_DESIGN = defaultCanvasRoomDesign();
const NO_ROOMS: readonly RoomDesignObject[] = [];

/** What a room of this layout is called (`surface.room.design`). */
export const roomTitleKey = (layout: string) => `layout.${isRoomLayoutId(layout) ? layout : 'custom'}` as const;

export interface RoomDesignState {
  /** What the room draws — the active room object's design, or the standup room. */
  design: CanvasRoomDesign;
  rooms: readonly RoomDesignObject[];
  active: RoomDesignObject | null;
  /** Whether this viewer may change the room. Null edits on the board ⇒ false. */
  editable: boolean;
  /** Write a design to the active room, creating the room object if there is none. A room a newer version saved is never written. */
  change: (next: CanvasRoomDesign) => void;
  /** Start the active room over from a preset (or create one from it). */
  applyPreset: (layout: RoomLayoutId) => void;
  /** Meet in this room from now on. */
  choose: (roomId: string) => void;
  /** Add an office from a file as a room object of its own and meet in it: one board edit, and no other room is written. Absent ⇒ not editable. */
  open?: RoomDesignerRooms['open'];
}

/** The room design an ancestor already read (`RoomDesignProvider`), so a surface rendered inside it does not read it again. */
const SharedRoomDesign = createContext<RoomDesignState | null>(null);

/**
 * Hands the room design one host read to everything it renders (the World hands it to the Room designer it hosts), so
 * the board's room objects are parsed ONCE per render for both.
 */
export function RoomDesignProvider({ value, children }: { value: RoomDesignState; children?: ReactNode }) {
  return createElement(SharedRoomDesign.Provider, { value }, children);
}

/**
 * THE ROOM'S DESIGN, as the room surface reads and writes it.
 *
 * Read off the board through the bridge (`canvasBoardBridge.tsx`) — the same way the
 * stations read it — so the room needs no new prop from the canvas to know what room
 * it is, and every write goes through the board's own edit path: autosave, undo,
 * locks and Brain's view of the object all come for free. A viewer who cannot edit
 * the board gets `editable: false` and no-op writers, so the designer can hide itself
 * without anyone passing it a `canEdit`.
 *
 * Inside a {@link RoomDesignProvider} it is the provider's reading: one parse, one state, shared.
 */
export function useRoomDesign(): RoomDesignState {
  const shared = useContext(SharedRoomDesign);
  const own = useRoomDesignRead(shared === null);
  return shared ?? own;
}

/** The reading itself. `reads` false (an ancestor already read it): the board's objects are not parsed here at all. */
function useRoomDesignRead(reads: boolean): RoomDesignState {
  const t = useTranslations('creationCanvas.surface.room.design');
  const board = useCanvasBoardBridge();
  const objects = reads ? board?.objects : undefined;
  const edits = reads ? board?.edits ?? null : null;
  const latestEdits = useLatestRef(edits);
  const rooms = useMemo(() => (objects ? roomDesignObjectsOf(objects) : NO_ROOMS), [objects]);
  const active = useMemo(() => activeRoomDesign(rooms), [rooms]);

  const write = useCallback((next: CanvasRoomDesign, layout: string) => {
    if (!edits || (active && isRoomDesignReadOnly(active.design))) return;
    if (active) {
      edits.patch(active.id, { roomDesign: next, roomLayout: layout });
      return;
    }
    // Named after what it is — "Boardroom", "Office kitchen" — until somebody renames it.
    edits.add('room', roomObjectFields(t(roomTitleKey(layout)), next, new Date().toISOString()));
  }, [active, edits, t]);

  const change = useCallback((next: CanvasRoomDesign) => write(next, next.layout), [write]);
  const applyPreset = useCallback((layout: RoomLayoutId) => write(roomLayoutDesign(layout), layout), [write]);
  const choose = useCallback((roomId: string) => {
    edits?.patch(roomId, { activatedAt: chosenAfter(active) });
  }, [active, edits]);
  const open = useMemo<RoomDesignState['open']>(() => (edits ? (next, title) => {
    const id = edits.add('room', roomObjectFields(title || t(roomTitleKey(next.layout)), next, chosenAfter(active)));
    return { id, undo: () => latestEdits.current?.remove([id]) };
  } : undefined), [active, edits, latestEdits, t]);

  const design = active?.design ?? STANDUP_DESIGN, editable = !!edits;
  // One stable state per reading, so a provider's consumers re-render only when the room changes.
  return useMemo(
    () => ({ design, rooms, active, editable, change, applyPreset, choose, ...(open && { open }) }),
    [design, rooms, active, editable, change, applyPreset, choose, open],
  );
}
