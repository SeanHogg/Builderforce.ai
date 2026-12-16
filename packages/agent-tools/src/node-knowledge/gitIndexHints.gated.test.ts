/**
 * DEFER-G023: `gitIndexHints` asks `rev-parse` FIRST and starts no other git outside a work tree (a non-git folder cost three
 * spawns in one tick before); inside one, ls-files and status run concurrently, each started on its own loop turn. The git
 * exec is injected through `createGitRunner`: no git is run here.
 */

import { describe, expect, it } from 'vitest';
import { createGitRunner, type GitExec } from '../node-git-history.js';
import { GIT_LS_FILES_ARGS, GIT_STATUS_ARGS, gitIndexHints } from './gitIndexHints.js';

type Answer = { error: Error | null; stdout: string; stderr: string };

/**
 * An exec answering by subcommand. Each start records the loop iteration it ran in: a self-rescheduling immediate bumps the
 * counter once per iteration, so two starts with the same number started in the same macrotask. With `pairUp`, every start
 * after rev-parse is held until two are in flight (a caller that ran them one after the other would never finish).
 */
function fakeGit(answer: (args: string[]) => Answer, opts: { pairUp?: boolean } = {}) {
    let loop = 0;
    let running = true;
    const tick = (): void => { loop += 1; if (running) setImmediate(tick); };
    setImmediate(tick);
    const starts: Array<{ sub: string; loop: number }> = [];
    const held: Array<() => void> = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const exec: GitExec = (args, _options, callback) => {
        const rest = args.slice(2); // past `-c core.quotepath=false`
        const sub = rest.find((a) => !a.startsWith('-')) ?? '';
        starts.push({ sub, loop });
        const a = answer(rest);
        if (!opts.pairUp || sub === 'rev-parse') { callback(a.error, a.stdout, a.stderr); return; }
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        held.push(() => { inFlight -= 1; callback(a.error, a.stdout, a.stderr); });
        if (held.length === 2) for (const finish of held.splice(0)) finish();
    };
    return { run: createGitRunner({ exec }), starts, maxInFlight: () => maxInFlight, stop: () => { running = false; } };
}

const notARepo = (): Answer => ({ error: Object.assign(new Error('Command failed'), { code: 128 }), stdout: '', stderr: 'fatal: not a git repository (or any of the parent directories): .git' });

const workTree = (args: string[]): Answer => {
    if (args[0] === 'rev-parse') return { error: null, stdout: 'true\npkg/\n', stderr: '' };
    // ls-files runs in the root (its paths are root-relative); status names repository-relative paths.
    if (args.join(' ') === GIT_LS_FILES_ARGS.join(' ')) return { error: null, stdout: ['H 100644 aaa 0\tsrc/clean.ts', 'H 100644 bbb 0\tsrc/edited.ts'].join('\0') + '\0', stderr: '' };
    if (args.join(' ') === GIT_STATUS_ARGS.join(' ')) return { error: null, stdout: `1 .M N... 100644 100644 100644 ${'0'.repeat(40)} ${'0'.repeat(40)} pkg/src/edited.ts\0`, stderr: '' };
    return { error: new Error(`unexpected git ${args.join(' ')}`), stdout: '', stderr: '' };
};

describe('git index hints: the gated git runs', () => {
    it('regression: outside a work tree exactly ONE git (rev-parse) starts and the result is undefined', async () => {
        const git = fakeGit(notARepo);
        const hints = await gitIndexHints('/not-a-repo', { run: git.run });
        git.stop();
        expect(hints).toBeUndefined();
        expect(git.starts.map((s) => s.sub)).toEqual(['rev-parse']);
    });

    it('regression: inside a .git dir (rev-parse answers "false") still only rev-parse starts', async () => {
        const git = fakeGit(() => ({ error: null, stdout: 'false\n', stderr: '' }));
        expect(await gitIndexHints('/repo/.git', { run: git.run })).toBeUndefined();
        git.stop();
        expect(git.starts.map((s) => s.sub)).toEqual(['rev-parse']);
    });

    it('regression: in a work tree no two git starts share a macrotask, and the GitHints contract holds', async () => {
        const git = fakeGit(workTree);
        const hints = await gitIndexHints('/repo/pkg', { run: git.run, now: () => 1_000 });
        git.stop();
        expect(git.starts.map((s) => s.sub)).toEqual(['rev-parse', 'ls-files', 'status']);
        expect(new Set(git.starts.map((s) => s.loop)).size).toBe(3);
        expect(hints).toEqual({ blobs: new Map([['src/clean.ts', 'aaa']]), takenAtNs: expect.anything() });
    });

    it('regression: ls-files and status still overlap (both in flight before either answers)', async () => {
        const git = fakeGit(workTree, { pairUp: true });
        const hints = await gitIndexHints('/repo/pkg', { run: git.run });
        git.stop();
        expect(git.maxInFlight()).toBe(2);
        expect([...hints!.blobs.keys()]).toEqual(['src/clean.ts']);
    });

    it('regression: a failed ls-files or status still gives undefined (the walk takes the stat path)', async () => {
        const git = fakeGit((args) => (args.includes('status') ? notARepo() : workTree(args)));
        expect(await gitIndexHints('/repo/pkg', { run: git.run })).toBeUndefined();
        git.stop();
    });
});
