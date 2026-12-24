/**
 * The machine store's ONE write-beside-then-rename convention and its fs error vocabulary.
 *
 * Every file the store writes (a model part, a migrated model, a tenant `manifest.json`) is
 * first written to its own part file `<target>.part-<pid>-<nonce>` and only then renamed over
 * the target: a reader never sees a half-written file, and two writers (two processes, or two
 * transfers in one) never share bytes. A part file whose writer process is gone is an orphan,
 * swept by {@link orphanPartsOf} before the next write of the same target.
 *
 * Node only (fs).
 */
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';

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

/** Part files of `target` beside it; `orphans` = only those whose writer is gone (or the legacy unowned `.part`). */
export async function partsOf(target: string, orphans: boolean): Promise<string[]> {
    const where = path.dirname(target);
    const name = path.basename(target);
    let entries: string[];
    try {
        entries = await fs.readdir(where);
    } catch {
        return [];
    }
    return entries
        .filter((entry) => entry === `${name}.part` || (entry.startsWith(`${name}.part-`) && PART.test(entry)))
        .filter((entry) => !orphans || !PART.test(entry) || !alive(Number(PART.exec(entry)![1])))
        .map((entry) => path.join(where, entry));
}

/** Delete `target`'s orphaned part files (a crashed writer's leftovers). */
export async function sweepOrphanParts(target: string): Promise<void> {
    await Promise.all((await partsOf(target, true)).map((orphan) => fs.rm(orphan, { force: true })));
}

/** The rename refusals of a target another process holds open (Windows: an engine mapping the weights, a scanner, an indexer). */
const RENAME_BLOCKED = new Set(['EPERM', 'EBUSY', 'EACCES']);

/**
 * Rename `part` over `target`. When the target is held open and the rename is refused
 * (EPERM / EBUSY / EACCES), `targetIsSame()` decides: the file already there IS what the part
 * holds (verified the same way) ⇒ that copy stands and the write is done; else — or with no
 * check — the refusal is rethrown. The caller removes the part either way.
 */
export async function renameOverTarget(part: string, target: string, targetIsSame?: () => Promise<boolean>): Promise<void> {
    try {
        await fs.rename(part, target);
    } catch (e) {
        if (!targetIsSame || !RENAME_BLOCKED.has((e as NodeJS.ErrnoException)?.code ?? '')) throw e;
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
): Promise<void> {
    const part = partFileOf(target);
    try {
        await write(part);
        await renameOverTarget(part, target, targetIsSame);
    } finally {
        await fs.rm(part, { force: true });
    }
}

/** The fs "no such file" failure: a missing file is an answer, not an error. */
export const isMissing = (e: unknown): boolean => (e as NodeJS.ErrnoException)?.code === 'ENOENT';

/** An error's message, for a report line. */
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
