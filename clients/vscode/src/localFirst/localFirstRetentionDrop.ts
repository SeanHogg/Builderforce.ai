import type { DroppedRow, MemoryLocalFirstStore } from "@builderforce/local-first";

/**
 * After a compaction published a base WITHOUT `rows` (judged before the lock), drop them from this window's memory — but only a
 * row that is still EXACTLY the version judged. A row another window updated in the gap reached the new base through the
 * tail copy; deleting it here would let the next compaction erase that update for good.
 */
export async function dropRetainedRows(memory: Pick<MemoryLocalFirstStore, "read" | "applyDelta">, rows: readonly DroppedRow[]): Promise<void> {
  const unchanged = await memory.read(async (tx) => {
    const same: Array<{ entityType: DroppedRow["entityType"]; id: string }> = [];
    for (const row of rows) {
      const current = await tx.get(row.entityType, row.id);
      if (current && current.version === row.version && current.updatedAt === row.updatedAt) same.push({ entityType: row.entityType, id: row.id });
    }
    return same;
  });
  if (unchanged.length > 0) memory.applyDelta({ deletedRecords: unchanged });
}
