/**
 * A BOARD'S CHILD RECORDS — the objects, connections, transcript messages and media manifests that name
 * it (`boardId`), read through secondary indexes: reading one board costs that board, never a walk of
 * every board on the device.
 */

import { defineRecordIndex, selectByIndex, type LocalFirstTransaction, type LocalRecord } from '@builderforce/local-first';
import {
  CANVAS_EDGE,
  CANVAS_MEDIA,
  CANVAS_OBJECT,
  CANVAS_TIMELINE,
  type EdgePayload,
  type MediaPayload,
  type ObjectPayload,
  type TimelinePayload,
} from './boardRecords';

const OBJECTS_BY_BOARD = defineRecordIndex<ObjectPayload>(CANVAS_OBJECT, 'by-board', (row) => row.payload.boardId);
const EDGES_BY_BOARD = defineRecordIndex<EdgePayload>(CANVAS_EDGE, 'by-board', (row) => row.payload.boardId);
const TIMELINE_BY_BOARD = defineRecordIndex<TimelinePayload>(CANVAS_TIMELINE, 'by-board', (row) => row.payload.boardId);
const MEDIA_BY_BOARD = defineRecordIndex<MediaPayload>(CANVAS_MEDIA, 'by-board', (row) => row.payload.boardId);

export interface BoardChildren {
  objects: LocalRecord<ObjectPayload>[];
  edges: LocalRecord<EdgePayload>[];
  timeline: LocalRecord<TimelinePayload>[];
  media: LocalRecord<MediaPayload>[];
}

const byCreation = (a: LocalRecord, b: LocalRecord): number => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id);

/** A board's LIVE object records, in creation order (z-order). */
export async function objectRecordsOf(tx: LocalFirstTransaction, boardId: string): Promise<LocalRecord<ObjectPayload>[]> {
  return (await selectByIndex(tx, OBJECTS_BY_BOARD, boardId)).sort(byCreation);
}

/** A board's LIVE child records, in creation order (z-order for objects). */
export async function childRecordsOf(tx: LocalFirstTransaction, boardId: string): Promise<BoardChildren> {
  const [objects, edges, timeline, media] = await Promise.all([
    objectRecordsOf(tx, boardId),
    selectByIndex(tx, EDGES_BY_BOARD, boardId),
    selectByIndex(tx, TIMELINE_BY_BOARD, boardId),
    selectByIndex(tx, MEDIA_BY_BOARD, boardId),
  ]);
  return {
    objects,
    edges: edges.sort(byCreation),
    timeline: timeline.sort(byCreation),
    media: media.sort(byCreation),
  };
}
