/**
 * node-git-discovery.ts — THE in-process answer to "could git find a repository here?", for every Node module that would
 * otherwise start a git process only to learn there is none (the walk's index hints, the ignore matcher). Node-only.
 *
 * Starting a process is a synchronous fork on the host thread (79 ms on the gated rescan, Release run 50183571650; 25–30 ms
 * per `search_code` on the cloud bench host), so a folder with no `.git` anywhere above it starts no git at all.
 */

import { realpath, stat as fsStat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/** Environment that points git at a repository with no `.git` on the path: git is told, it does not discover. */
const GIT_LOCATION_ENV = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR'] as const;

/** Only "no such entry" means absent; anything else (EACCES, EPERM, EBUSY, EIO, ELOOP…) may hide a `.git`. */
const isAbsent = (err: unknown): boolean => {
    const code = (err as { code?: unknown } | null)?.code;
    return code === 'ENOENT' || code === 'ENOTDIR';
};

/** `dir` and each folder above it, nearest first, up to the filesystem root. */
function* selfAndAncestors(dir: string): Generator<string> {
    for (let d = resolve(dir); ; d = dirname(d)) {
        yield d;
        if (dirname(d) === d) return;
    }
}

/**
 * Whether `rootPath` or a folder above it holds a `.git` entry (a directory, or the `.git` FILE of a linked worktree or a
 * submodule): git's own discovery, by async stats, no process. Both the lexical path and the real path are walked, so a
 * symlinked root is never judged by the wrong chain. A `.git` found does not prove a work tree (git still decides); none found
 * proves there is none, unless `GIT_DIR` / `GIT_WORK_TREE` / `GIT_COMMON_DIR` is set (git may then use a repository anywhere),
 * and a stat that fails for any reason other than "absent" also answers true. Conservative on purpose: it answers false only
 * where git would fail with "not a git repository". A `.git` at `~` or at a drive root therefore keeps the fast path off for
 * everything under it; that is the intended direction, so the walk never stops early.
 * O(path depth) stats, independent of the workspace's size. `stat` and `env` are injectable for tests.
 */
export async function gitDirAbove(
    rootPath: string,
    stat: (p: string) => Promise<unknown> = (p) => fsStat(p),
    env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
    if (GIT_LOCATION_ENV.some((name) => env[name])) return true;
    const real = await realpath(rootPath).catch(() => undefined);
    // One list, each folder once (at most 2 × path depth): the lexical chain, then the real chain's folders not already in it.
    // Serial on purpose: the nearest `.git` ends the walk, so most calls in a repo stat one folder.
    const folders = new Set([...selfAndAncestors(rootPath), ...(real ? selfAndAncestors(real) : [])]);
    for (const dir of folders) {
        if (await stat(join(dir, '.git')).then(() => true, (err: unknown) => !isAbsent(err))) return true;
    }
    return false;
}
