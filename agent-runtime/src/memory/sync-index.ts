import type { DatabaseSync } from "node:sqlite";
import { bumpSyncProgressCompleted, type SyncProgressState } from "./sync-progress.js";

export async function indexFileEntryIfChanged<
  TEntry extends { path: string; hash: string },
>(params: {
  db: DatabaseSync;
  source: string;
  needsFullReindex: boolean;
  entry: TEntry;
  indexFile: (entry: TEntry) => Promise<void>;
  progress?: SyncProgressState;
}): Promise<boolean> {
  const record = params.db
    .prepare(`SELECT hash FROM files WHERE path = ? AND source = ?`)
    .get(params.entry.path, params.source) as { hash: string } | undefined;
  if (!params.needsFullReindex && record?.hash === params.entry.hash) {
    bumpSyncProgressCompleted(params.progress);
    return false;
  }
  await params.indexFile(params.entry);
  bumpSyncProgressCompleted(params.progress);
  return true;
}
