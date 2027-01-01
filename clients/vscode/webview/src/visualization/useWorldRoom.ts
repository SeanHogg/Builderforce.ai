import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canvasRoomDesignFrom, defaultCanvasRoomDesign, isRoomDesignReadOnly, roomLayoutDesign, type CanvasRoomDesign, type RoomLayoutId } from '@builderforce/creation-canvas-contract';
import type { WorldRoom } from '@builderforce/knowledge-graph-view';
import { useRoomView, type RoomPieceSelection, type RoomPrevious } from '@builderforce/knowledge-graph-view/room-designer';
import { post, request } from '../bridge/bridgeTransport';
import { AGENT_WORLD_ROOM_READ, AGENT_WORLD_ROOM_WRITE, type AgentWorldRoomReply } from '../../../src/panels/agentWorldFrames';

/** How long an edit settles before it is written to `.builderforce/hq.room.json`: a drag is many edits, one write. */
export const WORLD_ROOM_WRITE_MS = 400;

export interface WorldRoomState {
  /** The World's HQ room (`AgentWorldSurface`'s `room`): the design, its ONE writer and the ONE picked piece. */
  room: WorldRoom;
  design: CanvasRoomDesign;
  change(next: CanvasRoomDesign): void;
  applyPreset(layout: RoomLayoutId): void;
  /** The room a file replaced, for the designer's Undo. */
  previous: RoomPrevious;
  selection: RoomPieceSelection;
}

/**
 * THE VS CODE WORLD'S HQ ROOM — the design the World's Design mode and its Room design tab edit, kept in the workspace at
 * `.builderforce/hq.room.json` (`agentWorld/worldRoomHost.ts`): read once when the World opens, written after each edit (debounced,
 * and flushed when the World closes). One writer (`change`) for the stage's grips and the tab's buttons, as on the web canvas.
 */
export function useWorldRoom(pieceName: (kind: string) => string, readModel?: WorldRoom['readModel']): WorldRoomState {
  const [design, setDesign] = useState<CanvasRoomDesign>(defaultCanvasRoomDesign);
  /** The stored room is a newer client's: it is shown, and nothing here writes over it. */
  const readOnly = useRef(false);
  const [picked, setPicked] = useState<string | null>(null);
  const loaded = useRef(false);
  /** The person's latest edit made before the stored design arrived: it wins over the late read, and is written once it lands. */
  const early = useRef<CanvasRoomDesign | null>(null);
  const pending = useRef<{ design: CanvasRoomDesign; timer: ReturnType<typeof setTimeout> } | null>(null);
  /** The room a file replaced: kept in the workspace too, so Undo outlives the tab and the World. */
  const [before, setBefore] = useState<CanvasRoomDesign | null>(null);
  /** What the host has not been told of it yet (null: forget it). */
  const unsaved = useRef<CanvasRoomDesign | null | undefined>(undefined);
  const shown = useRef(design);
  shown.current = design;

  const flush = useCallback(() => {
    const next = pending.current;
    if (!next) return;
    clearTimeout(next.timer);
    pending.current = null;
    // The room this one replaces goes in the same message: the host stores it first.
    post(AGENT_WORLD_ROOM_WRITE, { design: next.design, ...(unsaved.current === undefined ? {} : { before: unsaved.current }) });
    unsaved.current = undefined;
  }, []);
  useEffect(() => flush, [flush]);

  const schedule = useCallback((next: CanvasRoomDesign) => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { design: next, timer: setTimeout(flush, WORLD_ROOM_WRITE_MS) };
  }, [flush]);

  useEffect(() => {
    let live = true;
    request<AgentWorldRoomReply>(AGENT_WORLD_ROOM_READ)
      .then((reply) => {
        if (!live) return;
        loaded.current = true;
        const stored = reply?.design != null ? canvasRoomDesignFrom(reply.design) : null;
        readOnly.current = stored !== null && isRoomDesignReadOnly(stored);
        if (reply?.before != null && unsaved.current === undefined) setBefore(canvasRoomDesignFrom(reply.before));
        // An edit made while the read was in flight is newer than the file: keep it on screen and write it, never the read.
        if (early.current && !readOnly.current) schedule(early.current);
        else if (stored) setDesign(stored);
      })
      .catch((error) => console.warn('[agent world] the HQ room could not be read', error))
      .finally(() => { if (live) { loaded.current = true; early.current = null; } });
    return () => { live = false; };
  }, [schedule]);

  const change = useCallback((next: CanvasRoomDesign) => {
    if (readOnly.current) return;
    setDesign(next);
    // Nothing is written before the stored design arrived (an unanswered read must not let the default room overwrite the
    // file); the edit is held and written when the read lands, in place of what it read.
    if (!loaded.current) { early.current = next; return; }
    schedule(next);
  }, [schedule]);
  const applyPreset = useCallback((layout: RoomLayoutId) => change(roomLayoutDesign(layout)), [change]);
  const keep = useCallback((replaced: CanvasRoomDesign | null) => {
    if (readOnly.current) return;
    unsaved.current = replaced;
    setBefore(replaced);
    // Goes out with the next write, which an edit that follows at once takes over.
    if (loaded.current) schedule(pending.current?.design ?? shown.current);
  }, [schedule]);
  const previous = useMemo<RoomPrevious>(() => ({ design: before, keep }), [before, keep]);

  // Where the person is in the building, the same one on the stage and in the tab.
  const view = useRoomView(design);
  const room = useMemo<WorldRoom>(() => ({
    design, ...(isRoomDesignReadOnly(design) ? {} : { onChange: change }), pieceName: (piece) => pieceName(piece.kind), picked, onPick: setPicked, view,
    ...(readModel ? { readModel } : {}),
  }), [design, change, pieceName, picked, view, readModel]);
  const selection = useMemo<RoomPieceSelection>(() => ({ id: picked, select: setPicked, view }), [picked, view]);
  return { room, design, change, applyPreset, previous, selection };
}
