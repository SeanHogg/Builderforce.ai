/**
 * WHICH CODE MADE A ROOM'S DESIGN — kept on the local record, because the event that sends it can be another code's.
 *
 * The server keeps a stored room from a client that cannot read all of it (`contentKeepingStoredRoom`), unless the write declares
 * the newest room version its maker reads. An old app can lower a room offline, update, and have the new app send it: when a person
 * renames the card, when a conflict is settled, when a row is sent again. So the declaration follows the design and not the sender:
 *
 *   - set when this code makes the design: a new card, or a write that changes a design an older app cannot have lowered;
 *   - not sent for a change made over a room an older app may have lowered (`mayBeLowered`), until the server's copy is read in:
 *     the record keeps that app's version instead, so the next change knows it too, also once the design has levels again;
 *   - implied by a record read in from the server, whose design is the server's own;
 *   - carried through every other write of the record;
 *   - absent on what an older app wrote. Its writes build `provenance` anew, so they also drop a mark set here.
 *
 * It lives in `provenance`, never in the payload, which must stay equal to the server's.
 */

import { ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, canvasRoomDesignFrom, declareRoomSupport } from '@builderforce/creation-canvas-contract';
import type { LocalEntityType, LocalRecord } from '@builderforce/local-first';
import { CANVAS_OBJECT, samePayload, type ObjectPayload } from './boardRecords';
import { localProvenance } from './boardWriter';

type Provenanced = Pick<LocalRecord, 'provenance' | 'deletedAt' | 'payload'>;

/** Recorded on a design made over a room an older app may have lowered: that app's version, whatever the design needs by now. */
const LOWERED_ROOM_SCHEMA = ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION - 1;

export interface RoomWrite {
  entityType: LocalEntityType;
  payload: unknown;
  /** The record this payload's room design comes from, when the write only carries it (another tab's proposal, a rewritten media link). */
  designOf?: Provenanced;
}

/** The newest room version the maker of this record's design reads; undefined when nobody said. */
function declaredBy(record: Provenanced): number | undefined {
  // A tombstone can be stamped as the server's over this device's own payload, so only a live one is a server read.
  if (record.provenance?.source === 'imported' && !record.deletedAt) return declareRoomSupport({ kind: 'room' }).roomSchema;
  return record.provenance?.roomSchema;
}

const designIn = (payload: unknown): unknown => {
  const { roomDesign, roomLayout } = ((payload as ObjectPayload | null)?.content ?? {}) as { roomDesign?: unknown; roomLayout?: unknown };
  return { roomDesign: roomDesign ?? null, roomLayout: roomLayout ?? null };
};

/**
 * Whether an older app may have lowered this room: it is recorded so, or nobody declared this live room and its design needs no
 * version 3. A design made over it starts from what that app left, so it says nothing about the levels the server may still hold.
 */
function mayBeLowered(record: Provenanced): boolean {
  const { kind, content } = record.payload as ObjectPayload;
  if (kind !== 'room') return false;
  const declared = declaredBy(record);
  if (declared !== undefined) return declared < ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION;
  return !record.deletedAt && canvasRoomDesignFrom(content?.roomDesign).schemaVersion < ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION;
}

/** The provenance of a local write over `existing`, with the declaration its room design has. */
export function writeProvenance(
  ctx: { deviceId: string; tabId?: string },
  existing: Provenanced | undefined,
  write: RoomWrite,
): NonNullable<LocalRecord['provenance']> {
  const provenance = localProvenance(ctx);
  if (write.entityType !== CANVAS_OBJECT) return provenance;
  const carries = existing && (mayBeLowered(existing) || samePayload(designIn(existing.payload), designIn(write.payload)));
  const carried = write.designOf ?? (carries ? existing : undefined);
  const maker = carried ? declaredBy(carried) : declareRoomSupport(write.payload as ObjectPayload).roomSchema;
  const roomSchema = carried && mayBeLowered(carried) ? LOWERED_ROOM_SCHEMA : maker;
  return (write.payload as ObjectPayload).kind === 'room' && roomSchema !== undefined ? { ...provenance, roomSchema } : provenance;
}

/** What a record's event carries: a room with its declaration, when it has one that says it reads a building. */
export function eventPayloadOf(record: LocalRecord): unknown {
  if (record.entityType !== CANVAS_OBJECT || (record.payload as ObjectPayload).kind !== 'room') return record.payload;
  const roomSchema = declaredBy(record);
  return roomSchema === undefined || roomSchema < ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION ? record.payload : { ...(record.payload as ObjectPayload), roomSchema };
}
