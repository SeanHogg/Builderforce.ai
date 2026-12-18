/**
 * Release run 50183571650: the rescan of a NON-git folder spent 79 ms of the host thread in one `child_process.spawn` (a
 * synchronous fork) for `git rev-parse`, only to learn there is no work tree. The walk's hints (`walkGitIndexHints`) now look
 * for a `.git` above the root first, by async stats: none ⇒ no git starts at all. The git exec is injected; no git is run.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGitRunner, type GitExec } from '../node-git-history.js';
import { gitDirAbove, gitIndexHints } from './gitIndexHints.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tempDir = (): string => { const d = mkdtempSync(join(tmpdir(), 'git-above-')); dirs.push(d); return d; };

/** A git exec that records every start and answers "not a repository". */
function recordingGit() {
    const starts: string[][] = [];
    const exec: GitExec = (args, _options, callback) => {
        starts.push(args.slice(2));
        callback(Object.assign(new Error('Command failed'), { code: 128 }), '', 'fatal: not a git repository');
    };
    return { run: createGitRunner({ exec }), starts };
}

describe('the walk\'s git hints start no git outside a .git tree', () => {
    it('regression: with no .git above the root, gitIndexHints starts ZERO git processes and answers undefined', async () => {
        const git = recordingGit();
        const hints = await gitIndexHints('/no/repo/here', { run: git.run, workTreeCheck: async () => false });
        expect(hints).toBeUndefined();
        expect(git.starts).toEqual([]);
    });

    it('regression: with a .git above the root, rev-parse still decides (one start when git says it is not a work tree)', async () => {
        const git = recordingGit();
        expect(await gitIndexHints('/repo/pkg', { run: git.run, workTreeCheck: async () => true })).toBeUndefined();
        expect(git.starts.map((a) => a[0])).toEqual(['rev-parse']);
    });

    it('gitDirAbove finds a .git directory or a linked worktree\'s .git FILE in the root or any folder above it', async () => {
        const repo = tempDir();
        mkdirSync(join(repo, '.git'));
        mkdirSync(join(repo, 'pkg', 'src'), { recursive: true });
        expect(await gitDirAbove(join(repo, 'pkg', 'src'))).toBe(true);
        const worktree = tempDir();
        writeFileSync(join(worktree, '.git'), 'gitdir: /elsewhere/.git/worktrees/w\n');
        expect(await gitDirAbove(worktree)).toBe(true);
    });

    it('gitDirAbove walks up to the filesystem root and answers false when no folder holds a .git', async () => {
        const asked: string[] = [];
        const missing = async (p: string): Promise<never> => { asked.push(p); throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); };
        expect(await gitDirAbove(join(tmpdir(), 'a', 'b'), missing, {})).toBe(false);
        expect(asked.length).toBeGreaterThanOrEqual(3);
        expect(asked.every((p) => p.endsWith('.git'))).toBe(true);
    });

    it('a stat that fails for another reason than "absent" (EACCES) leaves the decision to rev-parse (true)', async () => {
        const denied = async (): Promise<never> => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); };
        expect(await gitDirAbove(join(tmpdir(), 'a'), denied, {})).toBe(true);
    });

    it('regression: GIT_DIR set ⇒ true without a stat (git may use a repository anywhere, so rev-parse decides)', async () => {
        const stat = vi.fn(async (): Promise<never> => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); });
        expect(await gitDirAbove(join(tmpdir(), 'a'), stat, { GIT_DIR: '/elsewhere/.git' })).toBe(true);
        expect(stat).not.toHaveBeenCalled();
    });
});
