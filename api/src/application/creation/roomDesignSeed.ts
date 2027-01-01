/**
 * A NEW BOARD THAT HOLDS ONE ROOM — the create-session body's optional `roomDesign` (any `.room.json`) as the room object the board is
 * seeded with, so the room can be listed in the marketplace through the same publish route the canvas uses
 * (`POST /api/creation-listings`, `{ sessionId, objectId }`). Released versions of the VS Code extension send the office they kept in
 * the opened folder this way. Newer ones do not: there, as on the web, the office is an object of the session from the start.
 *
 * The design is read through the contract's ONE defensive reader (`canvasRoomDesignFrom`): whatever arrives, what is stored is a
 * design the canvas, the World and the marketplace's Stage checks all read the same way. Whether a body IS a room is the
 * contract's ONE predicate (`isRoomDesignDocument`), checked by the use case before anything is read; nothing here validates again.
 * The object is written by the route's one board-creation primitive (`newCreationSessionStatements`), never inserted on its own.
 */

import { canvasRoomDesignFrom, roomDesignSummary } from '@builderforce/creation-canvas-contract';
import type { GraphObjectInput } from './creationGraphWriter';

/** The room card the new board starts with: the read design, its layout and a title that says what it holds. */
export function roomDesignSeedObject(raw: unknown, input: { id: string; title?: string | undefined; now?: Date; column?: number }): GraphObjectInput {
  const design = canvasRoomDesignFrom(raw);
  const summary = roomDesignSummary(design);
  const title = input.title?.trim().slice(0, 160) || `Room (${summary.seats})`;
  return {
    id: input.id,
    kind: 'room',
    resourceType: null,
    resourceId: null,
    // One column per card already on the new board (the same 360-wide step the project cards use), so it never covers one.
    canvasData: { x: 120 + (input.column ?? 0) * 360, y: 100, w: 320, h: 220 },
    content: {
      kind: 'room',
      title,
      status: 'Ready',
      roomLayout: design.layout,
      roomDesign: design,
      activatedAt: (input.now ?? new Date()).toISOString(),
    },
  };
}
