/**
 * A NEW BOARD THAT HOLDS ONE ROOM — the create-session body's optional `roomDesign` (the VS Code World's `.builderforce/hq.room.json`,
 * or any `.room.json`) as the room object the board is seeded with, so the room can be listed in the marketplace through the same
 * publish route the canvas uses (`POST /api/creation-listings`, `{ sessionId, objectId }`).
 *
 * The design is read through the contract's ONE defensive reader (`canvasRoomDesignFrom`): whatever arrives, what is stored is a
 * design the canvas, the World and the marketplace's Stage checks all read the same way. Nothing here validates a second time.
 * The object is written by the route's one board-creation primitive (`newCreationSessionStatements`), never inserted on its own.
 */

import { canvasRoomDesignFrom, roomDesignSummary } from '@builderforce/creation-canvas-contract';
import type { GraphObjectInput } from './creationGraphWriter';

/** A design was sent only when the field is an object (the reader turns anything else into the default room, which nobody asked for). */
export function hasRoomDesign(value: unknown): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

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
