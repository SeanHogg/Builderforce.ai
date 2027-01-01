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
import { isMissing, isMissingDir, isPartFileName, messageOf, writeThroughPart } from './partFile.js';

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

/** Which shipped models this person has been given already, so one they removed does not come back. */
export interface SeededModels {
  has(file: string): boolean;
  add(file: string): Promise<unknown> | unknown;
}

/**
 * Put the models that an installer ships (`.gguf` files in `from`) into the machine store, where every reader
 * looks: the chat, `bfi ls`, Model Studio. Each is copied once and never over a file already there; `from` is
 * left as it is. A missing `from` is an install that ships none. Failures are reported, and tried again next start.
 */
export async function seedModelStore(from: string, to: string, seeded: SeededModels, report: (error: unknown) => void): Promise<string[]> {
  const copied: string[] = [];
  let names: string[];
  try {
    names = (await fs.readdir(from)).filter((name) => /\.gguf$/i.test(name) && !seeded.has(name));
  } catch (e) {
    if (!isMissing(e)) report(new Error(`model_store_seed_failed: cannot read ${from}: ${messageOf(e)}`));
    return copied;
  }
  for (const name of names) {
    const target = path.join(to, name);
    try {
      if (!(await exists(target))) {
        await fs.mkdir(to, { recursive: true });
        await writeThroughPart(target, (part) => fs.copyFile(path.join(from, name), part));
        copied.push(name);
      }
      await seeded.add(name);
    } catch (e) {
      report(new Error(`model_store_seed_failed: ${name}: ${messageOf(e)}`));
    }
  }
  return copied;
}
