/**
 * What a deleted record keeps in place of its value, ONE rule for every importer and for the canvas
 * projection. `deletedAt` is what says the record is gone, and every reader (pull, the client's
 * merge) decides on it alone. A record on a board keeps the `boardId`, which is how pull and the
 * access check find its board; a board keeps only its deleted status.
 * A value without a board id keeps no fields. Never null: `sync_records.payload` is NOT NULL.
 */
export function tombstonePayload(entityType: string, last: unknown): Record<string, unknown> {
  if (entityType === 'canvas-board') return { status: 'deleted' };
  const boardId = last && typeof last === 'object' ? (last as { boardId?: unknown }).boardId : undefined;
  return typeof boardId === 'string' ? { boardId } : {};
}
