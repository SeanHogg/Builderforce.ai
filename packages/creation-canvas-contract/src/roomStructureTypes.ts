/** The structure a schema 3 room design carries: levels, layers and what a piece is bound to (`roomStructure.ts` reads them). */

/** One floor of the building. */
export interface RoomLevel {
  id: string;
  name: string;
  /** Metres from the ground to this level's floor; negative for a basement. */
  elevation: number;
  /** Metres from its floor to its ceiling. */
  height: number;
}

/** A named set of pieces, such as Furniture or Network. */
export interface RoomLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
}

/** What a piece can belong to: a desk to a person or an agent, a room to a meeting or a session. */
export const ROOM_BINDING_KINDS = ['person', 'agent', 'meeting', 'session'] as const;
export type RoomBindingKind = (typeof ROOM_BINDING_KINDS)[number];

export interface RoomPieceBinding {
  kind: RoomBindingKind;
  /** The person's, agent's, meeting's or session's own id. */
  id: string;
}
