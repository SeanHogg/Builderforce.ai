/**
 * node-knowledge/gitIndexHints.ts — the plan's git fast path (PRD 41 B2 step 3), Node hosts only. In a git work tree:
 *
 *   - `git ls-files -v -s -z` names the index blob of every tracked file under the root (paths relative to the root, the cwd),
 *     keeping only entries git really compares (tag `H`: not assume-unchanged, not skip-worktree);
 *   - `git --no-optional-locks status --porcelain=v2 -z --untracked-files=no -- .` names every tracked file whose work tree
 *     differs from the index (paths relative to the repository root, so the root's `--show-prefix` is stripped). It never
 *     takes the index lock.
 *
 * A tracked file that status does not name is clean against the index: its blob id is a HINT the stat prefilter may use to
 * reuse a stored sha256 without a read (memory's `knowledge/statManifest.ts`). It is never an identity: facts are keyed by the content
 * hash. Not a work tree, no git, a timeout, any failure: undefined, and the walk takes the stat path. {@link gitBlobId} lets
 * the walk record a hint only for bytes whose blob id IS the index blob.
 */

import { createHash } from 'node:crypto';
import { stat as fsStat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { runGit, type GitRunner } from '../node-git-history.js';
import { msToNs, type GitHints } from '@seanhogg/builderforce-memory/knowledge';

/** git is a shortcut: past this the walk does not wait for it. */
export const GIT_HINTS_TIMEOUT_MS = 10_000;

/** Arguments of the ls-files run: `-v` tags each entry, so assume-unchanged and skip-worktree entries can be left out. */
export const GIT_LS_FILES_ARGS: readonly string[] = ['ls-files', '-v', '-s', '-z'];
/**
 * Arguments of the status run. `--no-optional-locks`: a background status never takes `.git/index.lock` to refresh the index,
 * so it cannot make the person's own `git` command fail with "index.lock exists".
 */
export const GIT_STATUS_ARGS: readonly string[] = ['--no-optional-locks', 'status', '--porcelain=v2', '-z', '--untracked-files=no', '--', '.'];

/**
 * Index entries of `git ls-files -v -s -z` git really checks (tag `H`), regular files only (stage 0, mode 100644/100755):
 * root-relative path → blob id. An assume-unchanged entry (lowercase tag) or a skip-worktree one (`S`) is one git does NOT
 * compare with the work tree, so status calling it clean says nothing about its bytes; symlinks and gitlinks are not files the
 * walk hashes.
 */
export function parseLsFilesStaged(out: string): Map<string, string> {
    const blobs = new Map<string, string>();
    for (const entry of out.split('\0')) {
        const tab = entry.indexOf('\t');
        if (tab < 0) continue;
        const [tag, mode, blob, stage] = entry.slice(0, tab).split(' ');
        if (tag !== 'H' || stage !== '0' || (mode !== '100644' && mode !== '100755') || !blob) continue;
        blobs.set(entry.slice(tab + 1), blob);
    }
    return blobs;
}

/**
 * The repository-relative paths `git status --porcelain=v2 -z` reports with a work tree that differs from the index (Y is not
 * `.`), plus every unmerged path. A path staged but unchanged since (`M.`) is clean against the index: its blob is the bytes.
 */
export function parseDirtyAgainstIndex(out: string): Set<string> {
    const dirty = new Set<string>();
    const entries = out.split('\0');
    for (let i = 0; i < entries.length; i++) {
        const entry = entries[i]!;
        const kind = entry[0];
        // Fields before the path: 1 → 8, 2 (rename/copy) → 9 and then the original path as the next entry, u → 10.
        const fields = kind === '1' ? 8 : kind === '2' ? 9 : kind === 'u' ? 10 : -1;
        if (fields < 0) continue;
        const parts = entry.split(' ');
        if (parts.length <= fields) continue;
        const path = parts.slice(fields).join(' '); // a path may hold spaces
        if (kind === 'u' || parts[1]![1] !== '.') dirty.add(path);
        if (kind === '2') i++; // the original path
    }
    return dirty;
}

export interface GitIndexHintsOptions {
    timeoutMs?: number;
    now?: () => number;
    run?: GitRunner;
    /** Asked before any git starts: false ⇒ not a work tree, undefined with no process. Omitted ⇒ `rev-parse` decides. */
    workTreeCheck?: (rootPath: string) => Promise<boolean>;
}

/**
 * Whether `rootPath` or a folder above it holds a `.git` entry (a directory, or the `.git` FILE of a linked worktree or a
 * submodule): git's own discovery, by async stats, no process. A `.git` found does not prove a work tree (`rev-parse` still
 * decides); none found proves there is none — unless `GIT_DIR` is set, which points git at a repository anywhere, so then
 * `rev-parse` decides. `stat` and `env` are injectable for tests.
 */
export async function gitDirAbove(rootPath: string, stat: (p: string) => Promise<unknown> = (p) => fsStat(p), env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
    if (env.GIT_DIR) return true;
    for (let dir = resolve(rootPath); ; dir = dirname(dir)) {
        // Only "no such entry" means absent; any other failure (a folder it may not read) leaves the decision to `rev-parse`.
        if (await stat(join(dir, '.git')).then(() => true, (err: unknown) => !isAbsent(err))) return true;
        if (dirname(dir) === dir) return false;
    }
}

const isAbsent = (err: unknown): boolean => {
    const code = (err as { code?: unknown } | null)?.code;
    return code === 'ENOENT' || code === 'ENOTDIR';
};

/** THE walk's git hints (every host's directory source): {@link gitIndexHints} behind {@link gitDirAbove}, so a non-git folder starts no git. */
export const walkGitIndexHints = (rootPath: string): Promise<GitHints | undefined> => gitIndexHints(rootPath, { workTreeCheck: (p) => gitDirAbove(p) });

/**
 * The clean tracked files under `rootPath` with their index blob ids, or undefined when git cannot say. `rev-parse` runs FIRST:
 * outside a work tree (a non-git folder) that one process is all it costs, and no ls-files or status is started (DEFER-G023).
 * Inside one, ls-files and status run concurrently, each started on its own turn by `runGit`'s gate. `run` is injectable for tests.
 */
export async function gitIndexHints(rootPath: string, opts: GitIndexHintsOptions = {}): Promise<GitHints | undefined> {
    const timeoutMs = opts.timeoutMs ?? GIT_HINTS_TIMEOUT_MS;
    const run = opts.run ?? runGit;
    const takenAtNs = msToNs((opts.now ?? Date.now)());
    // Starting a process is a synchronous fork on the host thread (79 ms on the gated rescan, Release run 50183571650): a folder
    // with no `.git` anywhere above it cannot be a work tree, so it starts none.
    if (opts.workTreeCheck && !(await opts.workTreeCheck(rootPath))) return undefined;
    const where = await run(rootPath, ['rev-parse', '--is-inside-work-tree', '--show-prefix'], { timeoutMs });
    if (where.stdout === undefined) return undefined;
    const [inside, prefix = ''] = where.stdout.split(/\r?\n/);
    if (inside !== 'true') return undefined;
    const [staged, status] = await Promise.all([
        run(rootPath, [...GIT_LS_FILES_ARGS], { timeoutMs }),
        run(rootPath, [...GIT_STATUS_ARGS], { timeoutMs }),
    ]);
    if (staged.stdout === undefined || status.stdout === undefined) return undefined;
    const blobs = parseLsFilesStaged(staged.stdout);
    for (const path of parseDirtyAgainstIndex(status.stdout)) {
        // A dirty path that is not under the root means the paths do not line up as assumed: trust none of them.
        if (!path.startsWith(prefix)) return undefined;
        blobs.delete(path.slice(prefix.length));
    }
    return { blobs, takenAtNs };
}

/** The git blob id of bytes: `sha1("blob <len>\0" + bytes)`, the id `git hash-object` gives a file with no filters. */
export function gitBlobId(bytes: Uint8Array): string {
    return createHash('sha1').update(`blob ${bytes.byteLength}\0`).update(bytes).digest('hex');
}
