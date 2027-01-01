/**
 * A piece of the arranged room as a place on the stage, and whom a room design binds its pieces to. Imports nothing, so the stage
 * entry can export it without the workforce model that `bindings.ts` stands people with.
 */

export interface WorldBinding {
  /** The bound piece or room's id on the stage. */
  pieceId: string;
  kind: "person" | "agent" | "meeting" | "session";
  /** A user's id, an agent's id in the World, a meeting's id or a session's id. */
  refId: string;
}

const PIECE = "piece:";
/** A piece of the arranged room as a place on the stage. The prefix keeps it apart from a file or a board object of the same name. */
export const worldPiecePlace = (pieceId: string): string => `${PIECE}${pieceId}`;
export const isPiecePlace = (place: string): boolean => place.startsWith(PIECE);

/** What a plate or a row says of where an agent is: nothing for a piece of furniture, whose id is no word for a person. */
export const focusText = (focus: string | undefined): string | undefined => (focus && !isPiecePlace(focus) ? focus : undefined);

/** An arranged room, as far as its bindings are concerned (`CanvasRoomDesign`, schema 3). */
export interface BoundRoom {
  furniture: readonly { id: string; binding?: { kind: WorldBinding["kind"]; id: string } }[];
}

/** THE reading of a room design's bindings, in the order of its pieces. No design, or one that binds nothing: none. */
export function roomBindings(design: BoundRoom | undefined): WorldBinding[] {
  return (design?.furniture ?? []).flatMap(({ id, binding }) => (binding ? [{ pieceId: worldPiecePlace(id), kind: binding.kind, refId: binding.id }] : []));
}
