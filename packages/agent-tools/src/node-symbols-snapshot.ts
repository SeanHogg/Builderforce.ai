/**
 * The persisted form of the definition index (`node-symbols.ts`): one place that encodes and decodes the snapshot, so the
 * index keeps only when to load and save it. The format is unchanged:
 * `{"v":1,"extractor"?:id,"files":[[relPath, mtime, size, [[name, kindIndex, line, exported01]…]]…]}`.
 */

import { SYMBOL_KINDS, type CodeSymbol } from "@builderforce/code/parse";

/** One file's definitions, stamped by the mtime + size they were parsed at. */
export interface SymbolFileEntry {
  mtime: number;
  size: number;
  symbols: CodeSymbol[];
}

/** Persisted snapshot: `[relPath, mtime, size, [[name, kindIndex, line, exported01]…]]`. */
type SnapshotFile = [string, number, number, Array<[string, number, number, 0 | 1]>];
interface Snapshot {
  v: 1;
  /** The extractor id that parsed it; absent = the regex extractor. */
  extractor?: string;
  files: SnapshotFile[];
}

/** Snapshot entries decoded or encoded between two looks at the time budget. */
export const SNAPSHOT_CHUNK = 256;

/**
 * The snapshot's files, in its order: none when it is not a v1 snapshot or `trusts` refuses the extractor that wrote it
 * (another extractor's symbols are re-parsed, never served), and only the paths `keep` accepts. `pause` is awaited every
 * {@link SNAPSHOT_CHUNK} entries. Throws on text that is not JSON.
 */
export async function* decodeSymbolSnapshot(
  text: string,
  trusts: (extractor: string | undefined) => boolean,
  keep: (rel: unknown) => rel is string,
  pause: () => Promise<void>,
): AsyncGenerator<[string, SymbolFileEntry]> {
  const snap = JSON.parse(text) as Snapshot;
  if (snap?.v !== 1 || !Array.isArray(snap.files)) return;
  if (!trusts(snap.extractor)) return;
  let decoded = 0;
  for (const [rel, mtime, size, symbols] of snap.files) {
    if (++decoded % SNAPSHOT_CHUNK === 0) await pause();
    if (!keep(rel)) continue;
    yield [rel, {
      mtime,
      size,
      symbols: symbols.map(([name, kind, line, exported]) => ({ name, kind: SYMBOL_KINDS[kind] ?? "function", line, exported: exported === 1 })),
    }];
  }
}

/** The snapshot text of `files`, stamped with `extractor` when it is not the default (regex) one. `pause` as in {@link decodeSymbolSnapshot}. */
export async function encodeSymbolSnapshot(
  files: Iterable<readonly [string, SymbolFileEntry]>,
  extractor: string | undefined,
  pause: () => Promise<void>,
): Promise<string> {
  const meta = { v: 1, ...(extractor !== undefined ? { extractor } : {}) };
  const rows: string[] = [];
  for (const [rel, entry] of [...files]) {
    if (rows.length % SNAPSHOT_CHUNK === 0) await pause();
    const row: SnapshotFile = [rel, entry.mtime, entry.size, entry.symbols.map(s => [s.name, SYMBOL_KINDS.indexOf(s.kind), s.line, s.exported ? 1 : 0])];
    rows.push(JSON.stringify(row));
  }
  return JSON.stringify(meta).slice(0, -1) + ',"files":[' + rows.join(",") + "]}";
}
