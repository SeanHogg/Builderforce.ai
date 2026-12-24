/**
 * The machine store's ONE write-beside-then-rename convention and its fs error vocabulary.
 *
 * Every file the store writes (a model part, a migrated model, a tenant `manifest.json`) is
 * first written to its own part file `<target>.part-<pid>-<nonce>` and only then renamed over
 * the target: a reader never sees a half-written file, and two writers (two processes, or two
 * transfers in one) never share bytes. A part file whose writer process is gone is an orphan,
 * swept by {@link sweepOrphanParts} (which reads them through {@link partsOf}) before the next
 * write of the same target.
 *
 * Node only (fs).
 */
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { isRenameBlocked, retryBlockedRename, type RenameRetry } from '../renameRetry.js';

/** `<file>.part-<pid>-<nonce>` → the writer's pid. */
const PART = /\.part-(\d+)-[0-9a-f]+$/;

/** Whether `name` is a part file (`<file>.part`, the legacy form, or `<file>.part-<pid>-<nonce>`). */
export function isPartFileName(name: string): boolean {
    return name.endsWith('.part') || PART.test(name);
}

/** A fresh part file for `target`, owned by this process. */
export function partFileOf(target: string): string {
    return `${target}.part-${process.pid}-${randomBytes(4).toString('hex')}`;
}

/** Whether `pid` is a live process (signal 0 probes without signalling). */
function alive(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch (e) {
        return (e as NodeJS.ErrnoException).code === 'EPERM';
    }
}

/** The default report of a store step that failed but does not stop the write (stderr: the host's log). */
export const reportStoreProblem = (line: string): void => console.error(line);

/**
 * Part files of `target` beside it; `orphans` = only those whose writer is gone (or the legacy
 * unowned `.part`). A folder that does not exist yet has none; any other readdir failure is
 * REPORTED (to `report`) and reads as none — the write that follows surfaces a real problem.
 */
export async function partsOf(target: string, orphans: boolean, report: (line: string) => void = reportStoreProblem): Promise<string[]> {
    const where = path.dirname(target);
    const name = path.basename(target);
    let entries: string[];
    try {
        entries = await fs.readdir(where);
    } catch (e) {
        if (!isMissing(e)) report(`[bfi] part files of ${target} unreadable: ${messageOf(e)}`);
        return [];
    }
    return entries
        .filter((entry) => entry === `${name}.part` || (entry.startsWith(`${name}.part-`) && PART.test(entry)))
        .filter((entry) => !orphans || !PART.test(entry) || !alive(Number(PART.exec(entry)![1])))
        .map((entry) => path.join(where, entry));
}

export interface SweepOptions {
    /**
     * Also remove the plain unowned `<name>.part` (default true: the store's own folders, where
     * only the store writes — `filePartTransfer.ts`). False in a folder the person chose (Downloads)
     * and in any temp folder (the editor's streamed Model Studio save uses false everywhere): a plain
     * `.part` there may be another program's download in progress (a browser's), so only the
     * pid-owned `<name>.part-<pid>-<nonce>` form this convention writes is ever removed.
     */
    includeLegacy?: boolean;
}

/** Delete `target`'s orphaned part files (a crashed writer's leftovers). */
export async function sweepOrphanParts(target: string, { includeLegacy = true }: SweepOptions = {}): Promise<void> {
    const orphans = (await partsOf(target, true)).filter((orphan) => includeLegacy || PART.test(orphan));
    await Promise.all(orphans.map((orphan) => fs.rm(orphan, { force: true })));
}

export type { RenameRetry };

/**
 * `fs.rename(from, to)` through THE blocked-rename retry policy ({@link retryBlockedRename}):
 * retried while refused as blocked (EPERM / EBUSY / EACCES) on win32, or on every platform with
 * `anyPlatform`. Any other refusal, or the last blocked one, is thrown.
 */
export function renameWithRetry(from: string, to: string, retry: RenameRetry = {}): Promise<void> {
    // `fs.rename` is read at call time, so a test's spy on it is the rename retried.
    return retryBlockedRename(() => fs.rename(from, to), retry);
}

/**
 * Rename `part` over `target`. A rename refused as blocked (EPERM / EBUSY / EACCES) is first
 * retried with a bounded backoff on Windows (`renameRetry.ts` `RENAME_RETRY_DELAYS_MS`); when it is still
 * refused, `targetIsSame()` decides: the file already there IS what the part holds (verified the
 * same way) ⇒ that copy stands and the write is done; else — or with no check — the refusal is
 * rethrown. The caller removes the part either way.
 */
export async function renameOverTarget(part: string, target: string, targetIsSame?: () => Promise<boolean>, retry: RenameRetry = {}): Promise<void> {
    try {
        await renameWithRetry(part, target, retry);
    } catch (e) {
        if (!targetIsSame || !isRenameBlocked(e)) throw e;
        if (!(await targetIsSame())) throw e;
    }
}

/**
 * Write `target` through its own part file: `write(part)` fills it, then it is renamed over
 * `target` ({@link renameOverTarget}, with `targetIsSame` deciding a held-open target). A failed
 * write or rename removes the part file, so nothing is left behind.
 */
export async function writeThroughPart(
    target: string,
    write: (part: string) => Promise<void>,
    targetIsSame?: () => Promise<boolean>,
    retry: RenameRetry = {},
): Promise<void> {
    const part = partFileOf(target);
    try {
        await write(part);
        await renameOverTarget(part, target, targetIsSame, retry);
    } finally {
        await fs.rm(part, { force: true });
    }
}

/** The fs "no such file" failure: a missing file is an answer, not an error. */
export const isMissing = (e: unknown): boolean => (e as NodeJS.ErrnoException)?.code === 'ENOENT';

/** An error's message, for a report line. */
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
