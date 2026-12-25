/**
 * knowledge/knowledgeWalk.ts — THE knowledge folder walker: the ONE breadth-first walk every
 * host reviews a folder by (the editor's and on-prem's `createFsDirectorySource`, the browser's
 * File System Access source). A host supplies only how to read one folder ({@link WalkPort});
 * the rules live here, once:
 *
 *   - install / build trees, VCS stores, `.worktrees/`, `*.local/`, vendored `_*_src/`
 *     ({@link WORKSPACE_SKIP_DIRS}) are never entered; a skipped folder with a reason is reported;
 *   - a root that is itself a git work tree skips a child folder with its own `.git` DIRECTORY
 *     (a vendored clone, reported 'nested-checkout'); a `.git` FILE (submodule / worktree link)
 *     is never a source and never triggers it; a root that is no work tree keeps every child;
 *   - inside `.builderforce/` only the review's two inputs are listed ({@link listsFile});
 *   - entries are sorted by name, so the order is deterministic; an unreadable folder is skipped and reported in `state.unreadable`.
 *
 * It yields a folder's files at a time (root-relative, `/`-separated), so a host can hash a folder
 * in parallel batches without changing the order. Pure: no `fs`, no `crypto`.
 */

import { isMarkedSkipDir, isSkippedDirName, isSkippedFileName, isVcsMetadataName, skippedDirReason, toPosixPath, WORKSPACE_SKIP_DIRS, type SkippedFolder } from '@builderforce/code/walk';
import { createWalkIgnore } from './walkIgnore.js';

/** What a walk needs of a host: one folder's entries (`rel` is root-relative, "" = the root). May throw (the folder is skipped). */
export interface WalkPort {
    readDirectory(rel: string): Promise<Array<[name: string, kind: 'file' | 'dir']>>;
    /** A file's text (root-relative). When given, every `.gitignore` the walk meets is applied as it goes, nested repos' included. */
    readText?(rel: string): Promise<string>;
}

export interface WalkOptions {
    /** Directory NAMES never walked; default {@link WORKSPACE_SKIP_DIRS}. */
    skipDirs?: ReadonlySet<string>;
    /** The walk stops once it has yielded this many files (default: no cap). */
    maxFiles?: number;
    /** Folders deeper than this many levels are not read: the root is depth 0 (default: no cap). */
    maxDepth?: number;
}

/** What a walk found besides the files; reset at the start of every walk. */
export interface WalkState {
    /** Folders left out by rule, with the reason. */
    skipped: SkippedFolder[];
    /** Folders the walk could not read (root-relative, "" = the root) and why: reported, so a consumer never mistakes a partial listing for the whole tree. */
    unreadable: Array<{ path: string; reason: string }>;
    /** Folders (root-relative, "" = the root) that hold a `.git` entry, directory or file. */
    gitRoots: Set<string>;
    /** Nested checkouts: everything under one is skipped too. */
    nestedCheckouts: Set<string>;
}

export const newWalkState = (): WalkState => ({ skipped: [], unreadable: [], gitRoots: new Set(), nestedCheckouts: new Set() });

/** The review's own inputs inside `.builderforce/` — everything else there is the host's state. */
const BUILDERFORCE_INPUTS: ReadonlySet<string> = new Set(['.builderforce/ignore', '.builderforce/partitions.json']);

/**
 * Whether a root-relative path sits in the host's own `.builderforce/` state (at any depth)
 * rather than being one of the review's two inputs — analysis output, snapshots, indexes.
 */
export function isBuilderforceState(rel: string): boolean {
    const path = toPosixPath(rel);
    return path.split('/').includes('.builderforce') && !BUILDERFORCE_INPUTS.has(path);
}

/** Whether a root-relative file is listed (`.builderforce/` holds only two review inputs). */
export function listsFile(rel: string): boolean {
    return !isBuilderforceState(rel);
}

const byName = (a: [string, unknown], b: [string, unknown]): number => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

/**
 * Walks the tree breadth-first, yielding each folder's listed files (sorted). Returns true when it
 * reached the end, false when it stopped at `maxFiles`. `state` is cleared and refilled as it goes.
 */
export async function* walkKnowledgeTree(
    port: WalkPort,
    opts: WalkOptions = {},
    state: WalkState = newWalkState(),
): AsyncGenerator<string[], boolean> {
    const { skipDirs = WORKSPACE_SKIP_DIRS, maxFiles = Number.POSITIVE_INFINITY, maxDepth = Number.POSITIVE_INFINITY } = opts;
    state.skipped.length = 0;
    state.unreadable.length = 0;
    state.gitRoots.clear();
    state.nestedCheckouts.clear();
    const ignore = port.readText ? createWalkIgnore(port.readText) : undefined;
    const queue: Array<{ dir: string; depth: number }> = [{ dir: '', depth: 0 }];
    let yielded = 0;
    let rootIsRepo = false;
    // Read by position, never `shift()`: the walk has no folder cap, and past ~16,000 queued entries each shift moves the whole array.
    for (let next = 0; next < queue.length; next++) {
        const { dir, depth } = queue[next]!;
        let entries: Array<[string, 'file' | 'dir']>;
        try {
            entries = await port.readDirectory(dir);
        } catch (error) {
            // An unreadable folder is skipped, never a failed review, but it is REPORTED: the listing is then partial (a caller retires nothing under it).
            state.unreadable.push({ path: dir, reason: `unreadable: ${error instanceof Error ? error.message : String(error)}` });
            continue;
        }
        if (entries.some(([name]) => name === '.git')) state.gitRoots.add(dir);
        if (!dir) rootIsRepo = entries.some(([name]) => name === '.git');
        else if (rootIsRepo && entries.some(([name, kind]) => name === '.git' && kind === 'dir')) {
            state.nestedCheckouts.add(dir);
            state.skipped.push({ path: dir, reason: 'nested-checkout' });
            continue;
        }
        // Every folder's own `.gitignore` (a nested repo's too, on a root that is no work tree) is learned before its entries are judged.
        if (ignore && entries.some(([name, kind]) => name === '.gitignore' && kind === 'file')) {
            const failed = await ignore.learn(dir ? `${dir}/.gitignore` : '.gitignore');
            if (failed) state.unreadable.push({ path: dir ? `${dir}/.gitignore` : '.gitignore', reason: `unreadable: ${failed.error}` });
        }
        const siblings = entries.map(([name]) => name);
        const files: string[] = [];
        for (const [name, kind] of [...entries].sort(byName)) {
            const rel = dir ? `${dir}/${name}` : name;
            if (kind === 'dir') {
                if (ignore?.ignoresDir(rel)) continue;
                if (!isSkippedDirName(name, skipDirs) && !isMarkedSkipDir(name, siblings) && !isVcsMetadataName(name)) {
                    if (depth + 1 < maxDepth) queue.push({ dir: rel, depth: depth + 1 });
                } else {
                    const reason = skippedDirReason(name);
                    if (reason) state.skipped.push({ path: rel, reason });
                }
                continue;
            }
            if (isVcsMetadataName(name) || !listsFile(rel) || isSkippedFileName(name)) continue; // a `.git` FILE is a link to a repository store, not a source
            if (ignore?.ignoresFile(rel)) continue;
            files.push(rel);
        }
        const room = maxFiles - yielded;
        const batch = files.length > room ? files.slice(0, room) : files;
        if (batch.length > 0) {
            yielded += batch.length;
            yield batch;
        }
        if (yielded >= maxFiles) return false;
    }
    return true;
}
