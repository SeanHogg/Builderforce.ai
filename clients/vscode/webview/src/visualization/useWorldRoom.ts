import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canvasRoomDesignFrom, defaultCanvasRoomDesign, isRoomDesignReadOnly, reapplyRoomEdit, roomLayoutDesign, type CanvasRoomDesign, type RoomLayoutId } from '@builderforce/creation-canvas-contract';
import type { WorldRoom } from '@builderforce/knowledge-graph-view';
import { useRoomView, type RoomPieceSelection, type RoomPrevious, type RoomUnavailable } from '@builderforce/knowledge-graph-view/room-designer';
import { request } from '../bridge/bridgeTransport';
import { AGENT_WORLD_ROOM_READ, AGENT_WORLD_ROOM_WRITE, type AgentWorldRoomReply, type AgentWorldRoomSaveReply } from '../../../src/panels/agentWorldFrames';
import { messageOf } from '../../../src/shared/messageOf';

/** How long an edit settles before it is written to `.builderforce/hq.room.json`: a drag is many edits, one write. */
export const WORLD_ROOM_WRITE_MS = 400;

/** The stored room is being read. */
const READING: RoomUnavailable = {};

/** A change that was not saved because the stored room had changed: it waits for the person. */
export interface RefusedRoomEdit {
  /** Make it again on the room shown now. */
  apply(): void;
  discard(): void;
}

export interface WorldRoomState {
  /** The World's HQ room (`AgentWorldSurface`'s `room`): the design, its ONE writer and the ONE picked piece. */
  room: WorldRoom;
  design: CanvasRoomDesign;
  /** Why the stored room is not here: it is still being read, or could not be. Nothing can be changed until it is null. */
  unavailable: RoomUnavailable | null;
  change(next: CanvasRoomDesign): void;
  applyPreset(layout: RoomLayoutId): void;
  /** The room a file replaced, for the designer's Undo. */
  previous: RoomPrevious;
  selection: RoomPieceSelection;
  refused: RefusedRoomEdit | null;
}

/**
 * THE VS CODE WORLD'S HQ ROOM — the design the World's Design mode and its Room design tab edit, kept in the workspace at
 * `.builderforce/hq.room.json` (`agentWorld/worldRoomHost.ts`): read when the World opens, written after each edit (debounced,
 * and flushed when the World closes). One writer (`change`) for the stage's grips and the tab's buttons, as on the web canvas.
 * Until the stored room was read there is nothing to change: an edit of the default room would be written over it. When the host
 * answers that the stored room is not the one this World read, that one is read and shown, and the edit is kept until the person
 * makes it again on that room (which can be refused again) or discards it. Nothing of it is written meanwhile.
 */
export function useWorldRoom(pieceName: (kind: string) => string, readModel?: WorldRoom['readModel']): WorldRoomState {
  const [design, setDesign] = useState<CanvasRoomDesign>(defaultCanvasRoomDesign);
  const [unavailable, setUnavailable] = useState<RoomUnavailable | null>(READING);
  /** The stored room was read, and it is not a newer client's (that one is shown, and nothing here writes over it). */
  const writable = useRef(false);
  /** Which read is the latest: an older one's answer, or one after the World closed, changes nothing. */
  const reads = useRef(0);
  const [picked, setPicked] = useState<string | null>(null);
  const pending = useRef<{ design: CanvasRoomDesign; timer: ReturnType<typeof setTimeout> } | null>(null);
  /** The room a file replaced: kept in the workspace too, so Undo outlives the tab and the World. */
  const [before, setBefore] = useState<CanvasRoomDesign | null>(null);
  /** What the host has not been told of it yet (null: forget it). */
  const unsaved = useRef<CanvasRoomDesign | null | undefined>(undefined);
  const shown = useRef(design);
  shown.current = design;
  /** The room as the disk last had it, as far as this World knows: what a refused edit was made on. */
  const stored = useRef(design);
  const [edit, setEdit] = useState<{ on: CanvasRoomDesign; made: CanvasRoomDesign } | null>(null);

  const read = useCallback(() => {
    const mine = ++reads.current;
    writable.current = false;
    setUnavailable(READING);
    // An edit of a room that is no longer the stored one is never written.
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    unsaved.current = undefined;
    request<AgentWorldRoomReply>(AGENT_WORLD_ROOM_READ)
      .then((reply) => {
        if (mine !== reads.current) return;
        const found = reply?.design != null ? canvasRoomDesignFrom(reply.design) : null;
        stored.current = found ?? shown.current;
        if (found) setDesign(found);
        setBefore(reply?.before != null ? canvasRoomDesignFrom(reply.before) : null);
        writable.current = found === null || !isRoomDesignReadOnly(found);
        setUnavailable(null);
      })
      .catch((error: unknown) => {
        console.warn('[agent world] the HQ room could not be read', error);
        if (mine === reads.current) setUnavailable({ message: messageOf(error) });
      });
  }, []);

  const flush = useCallback(() => {
    const next = pending.current;
    if (!next) return;
    clearTimeout(next.timer);
    pending.current = null;
    const from = reads.current;
    // The room this one replaces goes in the same message: the host stores it first.
    request<AgentWorldRoomSaveReply>(AGENT_WORLD_ROOM_WRITE, { design: next.design, ...(unsaved.current === undefined ? {} : { before: unsaved.current }) })
      .then((reply) => {
        if (from !== reads.current) return;
        if (!reply?.reload) { stored.current = next.design; return; }
        const on = stored.current;
        const made = pending.current?.design ?? shown.current;
        // One refused before and not decided yet goes with it: the person decides on both.
        setEdit((last) => ({ on, made: last ? reapplyRoomEdit(last.on, last.made, made) : made }));
        read();
      })
      .catch((error: unknown) => console.warn('[agent world] the HQ room\'s save was not answered', error));
    unsaved.current = undefined;
  }, [read]);
  // Closing: the last edit still goes out, and no answer is waited for.
  useEffect(() => {
    read();
    return () => { flush(); reads.current += 1; };
  }, [read, flush]);

  const schedule = useCallback((next: CanvasRoomDesign) => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { design: next, timer: setTimeout(flush, WORLD_ROOM_WRITE_MS) };
  }, [flush]);

  const change = useCallback((next: CanvasRoomDesign) => {
    if (!writable.current) return;
    setDesign(next);
    schedule(next);
  }, [schedule]);
  const applyPreset = useCallback((layout: RoomLayoutId) => change(roomLayoutDesign(layout)), [change]);
  const keep = useCallback((replaced: CanvasRoomDesign | null) => {
    if (!writable.current) return;
    unsaved.current = replaced;
    setBefore(replaced);
    // Goes out with the next write, which an edit that follows at once takes over.
    schedule(pending.current?.design ?? shown.current);
  }, [schedule]);
  const discard = useCallback(() => setEdit(null), []);
  const previous = useMemo<RoomPrevious>(() => ({ design: before, keep }), [before, keep]);

  // Where the person is in the building, the same one on the stage and in the tab.
  const view = useRoomView(design);
  const fixed = unavailable !== null || isRoomDesignReadOnly(design);
  const room = useMemo<WorldRoom>(() => ({
    design, ...(fixed ? {} : { onChange: change }), pieceName: (piece) => pieceName(piece.kind), picked, onPick: setPicked, view,
    ...(readModel ? { readModel } : {}),
  }), [design, fixed, change, pieceName, picked, view, readModel]);
  const selection = useMemo<RoomPieceSelection>(() => ({ id: picked, select: setPicked, view }), [picked, view]);
  // On a room that cannot be changed there is nothing to make it again on; it is still kept.
  const refused = useMemo<RefusedRoomEdit | null>(() => (edit && !fixed
    ? { apply: () => { change(reapplyRoomEdit(edit.on, edit.made, shown.current)); discard(); }, discard }
    : null), [edit, fixed, change, discard]);
  return { room, design, unavailable, change, applyPreset, previous, selection, refused };
}
