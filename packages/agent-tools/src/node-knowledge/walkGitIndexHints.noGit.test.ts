/**
 * Release run 50183571650: the rescan of a NON-git folder forked `git rev-parse` on the host thread (79 ms). The hints every host
 * hands its walk (`walkGitIndexHints`) start no git process at all when no `.git` is above the folder. Here the process module
 * itself is mocked, so ANY start through the default runner is counted.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const started = vi.hoisted(() => ({ execFile: [] as unknown[][], spawn: [] as unknown[][] }));
vi.mock('node:child_process', async (importOriginal) => ({
    ...(await importOriginal<typeof import('node:child_process')>()),
    execFile: vi.fn((...args: unknown[]) => {
        started.execFile.push(args);
        const callback = args.find((a) => typeof a === 'function') as ((err: unknown, out: string, errOut: string) => void) | undefined;
        callback?.(Object.assign(new Error('Command failed'), { code: 128 }), '', 'fatal: not a git repository');
        return {};
    }),
    spawn: vi.fn((...args: unknown[]) => { started.spawn.push(args); throw new Error('spawn is not expected here'); }),
}));

import { walkGitIndexHints } from './gitIndexHints.js';

const dirs: string[] = [];
afterEach(() => {
    vi.unstubAllEnvs();
    started.execFile.length = 0;
    started.spawn.length = 0;
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('walkGitIndexHints (the hints every host hands its walk)', () => {
    it('regression: a folder with no .git above it starts ZERO git processes', async () => {
        vi.stubEnv('GIT_DIR', '');
        const dir = mkdtempSync(join(tmpdir(), 'walk-no-git-'));
        dirs.push(dir);
        expect(await walkGitIndexHints(dir)).toBeUndefined();
        expect(started.execFile).toEqual([]);
        expect(started.spawn).toEqual([]);
    });

    it('with GIT_DIR set the folder may be a work tree anywhere: rev-parse decides (one start)', async () => {
        vi.stubEnv('GIT_DIR', join(tmpdir(), 'elsewhere.git'));
        const dir = mkdtempSync(join(tmpdir(), 'walk-git-dir-'));
        dirs.push(dir);
        expect(await walkGitIndexHints(dir)).toBeUndefined();
        expect(started.execFile).toHaveLength(1);
    });
});
