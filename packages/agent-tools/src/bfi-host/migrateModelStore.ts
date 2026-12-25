/**
 * Move a host's OLD private model folder into the ONE machine store (OWN-G006): the editor
 * kept its files under `globalStorage/local-models/bfi` and the agent runtime under
 * `~/.builderforce/models/bfi`, so `bfi ls` / `bfi serve` never saw what they downloaded.
 *
 * Once and idempotent: every top-level file of `from` is renamed into `to` (copied then
 * removed when the two are on different volumes); a file already in `to` is left where it
 * is and counted as skipped, never overwritten; a missing `from` is nothing to do. Download
 * part files (`<file>.part-*`) are not models and are not moved. A file that cannot be
 * moved is REPORTED through `report` and the rest still move: a catch reports, it never
 * just skips.
 *
 * Node only (fs).
 */
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { isMissingDir, isPartFileName, messageOf, writeThroughPart } from './partFile.js';

export interface ModelStoreMigration {
  moved: string[];
  skipped: string[];
  failed: string[];
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.stat(file);
    return true;
  } catch {
    return false;
  }
}

async function moveFile(source: string, target: string): Promise<void> {
  try {
    await fs.rename(source, target);
  } catch (e) {
    // Another volume (a store on another drive): copy through the store's own part file, renamed
    // into place only once complete — a cut-short copy is an orphan part, never a model a probe
    // reads as ready — then remove the original.
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
    await writeThroughPart(target, (part) => fs.copyFile(source, part));
    await fs.rm(source, { force: true });
  }
}

export async function migrateModelStore(from: string, to: string, report: (error: unknown) => void): Promise<ModelStoreMigration> {
  const result: ModelStoreMigration = { moved: [], skipped: [], failed: [] };
  if (path.resolve(from) === path.resolve(to)) return result;
  let entries: import('node:fs').Dirent[];
  try {
    entries = await fs.readdir(from, { withFileTypes: true });
  } catch (e) {
    if (!isMissingDir(e)) report(new Error(`model_store_migration_failed: cannot read ${from}: ${messageOf(e)}`));
    return result;
  }
  const files = entries.filter((entry) => entry.isFile() && !isPartFileName(entry.name));
  if (files.length === 0) return result;
  try {
    await fs.mkdir(to, { recursive: true });
  } catch (e) {
    report(new Error(`model_store_migration_failed: cannot create ${to}: ${messageOf(e)}`));
    result.failed.push(...files.map((entry) => entry.name));
    return result;
  }
  for (const entry of files) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (await exists(target)) {
      result.skipped.push(entry.name);
      continue;
    }
    try {
      await moveFile(source, target);
      result.moved.push(entry.name);
    } catch (e) {
      result.failed.push(entry.name);
      report(new Error(`model_store_migration_failed: ${entry.name}: ${messageOf(e)}`));
    }
  }
  return result;
}
