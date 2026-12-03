/**
 * What a SQLite knowledge file looks like on disk right now, as one string: the size and modified time of the database and of its
 * write-ahead log (a commit appends to the WAL long before a checkpoint touches the main file, so both are read). Equal signatures
 * mean nothing was committed between two reads; it is the graph worker's cheap "generation" for its cache of built view graphs
 * (`graphViewCache.ts`), where asking the store itself would mean opening a transaction. Never imports `vscode`.
 */

import { statSync } from "node:fs";

const partOf = (path: string): string => {
  try {
    const s = statSync(path);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return "-"; // an absent log is the normal state between checkpoints
  }
};

/** The signature of the database file `dbPath` and its `-wal`; undefined when the database file itself is absent (nothing to cache against). */
export function fileSignature(dbPath: string): string | undefined {
  const main = partOf(dbPath);
  return main === "-" ? undefined : `${main}|${partOf(`${dbPath}-wal`)}`;
}
