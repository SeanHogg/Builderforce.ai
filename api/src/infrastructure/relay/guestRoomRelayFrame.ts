import { CANVAS_PRESENCE_FRAME, canvasPresenceFrame, guestRoomOccupantId } from '@builderforce/creation-canvas-contract';

/**
 * What a guest-room client frame relays as.
 *
 * Every frame but one relays as sent — the open typing/busy/WebRTC protocol this room
 * has always carried. The canvas PRESENCE frame is the exception, because the canvas
 * keys it by `userId` and trusts that id: relayed verbatim, any guest could move another
 * guest's cursor or claim a Brain run in their name. So it gets exactly what
 * `SessionRoomDO` gives it — the contract's sanitizer, and an identity the ROOM stamps
 * ({@link guestRoomOccupantId}, the id the canvas roster uses) — and only on the `chat`
 * channel, from a socket whose visitor is on the persisted roster.
 */
export function guestRoomRelayFrame(
  frame: Record<string, unknown>,
  channel: string,
  occupant: { name: string; joinedAt: string } | null,
): object | null {
  if (frame.type !== CANVAS_PRESENCE_FRAME) return frame;
  if (channel !== 'chat' || !occupant) return null;
  const state = canvasPresenceFrame(frame);
  return state ? { ...state, type: CANVAS_PRESENCE_FRAME, userId: guestRoomOccupantId(occupant) } : null;
}
