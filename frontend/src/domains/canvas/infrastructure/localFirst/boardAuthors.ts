/**
 * WHO last wrote a server record, and when — read off a pulled record so a read-in can attribute the
 * stored version to the collaborator and a conflict can say whose value it is and when it was made.
 */

import type { LocalRecord } from '@builderforce/local-first';

/** The person and time of a record's last write, as the server recorded them. */
export interface RecordAuthor {
  actorId?: string;
  updatedAt: string;
}

/** The actor id the server's projection uses for a row that names no person. */
const PLATFORM_ACTOR = 'platform';

/** The author of a pulled record: its provenance's actor (never the platform's own) and its last-write time. */
export function authorOf(record: Pick<LocalRecord, 'provenance' | 'updatedAt' | 'occurredAt'>): RecordAuthor {
  const actorId = record.provenance?.actorId;
  return { ...(actorId && actorId !== PLATFORM_ACTOR ? { actorId } : {}), updatedAt: record.updatedAt || record.occurredAt };
}
