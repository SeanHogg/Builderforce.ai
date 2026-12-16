/**
 * DEFER-G023: every git process starts on its own turn of the event loop (the ONE start gate), while the processes still run
 * concurrently. Spawning costs the host thread several ms; three starts in one tick were one 68 ms block of the extension host.
 * The exec is injected: no git is run here.
 */

import { describe, expect, it } from 'vitest';
import { createGitRunner, type GitExec } from './node-git-history.js';
import { createGitStartGate, gitStartTurn } from './node-git-start-gate.js';

/**
 * A macrotask probe: a self-rescheduling immediate bumps `id` once per event-loop iteration (an immediate queued inside the check
 * phase runs on the NEXT iteration), so two starts that read the same id started in the same iteration.
 */
function loopProbe(): { id: () => number; stop: () => void } {
    let id = 0;
    let running = true;
    const tick = (): void => { id += 1; if (running) setImmediate(tick); };
    setImmediate(tick);
    return { id: () => id, stop: () => { running = false; } };
}

const laps = async (n: number): Promise<void> => { for (let i = 0; i < n; i++) await new Promise<void>((r) => setImmediate(r)); };

async function until(done: () => boolean, maxLaps = 100): Promise<void> {
    for (let i = 0; i < maxLaps && !done(); i++) await laps(1);
}

describe('git start gate', () => {
    it('regression: releases ONE waiter per turn, and asks for the next turn only from inside the previous one', async () => {
        const turns: Array<() => void> = [];
        const gate = createGitStartGate((release) => { turns.push(release); });
        const released: number[] = [];
        for (const i of [0, 1, 2]) void gate().then(() => { released.push(i); });
        expect(turns).toHaveLength(1); // three waiters, one turn asked for
        for (const expected of [[0], [0, 1], [0, 1, 2]]) {
            turns.shift()!();
            await laps(1);
            expect(released).toEqual(expected);
        }
        expect(turns).toHaveLength(0); // nothing left: the pump stops asking
        void gate().then(() => { released.push(3); });
        expect(turns).toHaveLength(1); // a later waiter starts the pump again
        turns.shift()!();
        await laps(1);
        expect(released).toEqual([0, 1, 2, 3]);
    });

    it('regression: runGit starts no two git processes in the same macrotask, and they still run concurrently', async () => {
        const probe = loopProbe();
        const starts: Array<{ args: string[]; loop: number }> = [];
        const pending: Array<() => void> = [];
        const exec: GitExec = (args, _options, callback) => {
            starts.push({ args, loop: probe.id() });
            pending.push(() => callback(null, `out:${args.at(-1)}`, ''));
        };
        const run = createGitRunner({ exec }); // the process's real gate (setImmediate turns)
        const all = Promise.all([run('/r', ['a']), run('/r', ['b']), run('/r', ['c'])]);
        await until(() => starts.length === 3);
        probe.stop();
        expect(starts.map((s) => s.args.at(-1))).toEqual(['a', 'b', 'c']);
        expect(new Set(starts.map((s) => s.loop)).size).toBe(3); // three loop iterations, one start each
        // Concurrent: all three were started before any finished.
        expect(pending).toHaveLength(3);
        for (const finish of pending) finish();
        expect((await all).map((r) => r.stdout)).toEqual(['out:a', 'out:b', 'out:c']);
    });

    it('regression: a run still passes core.quotepath=false, the timeout and the buffer to the exec, and reports a failure with its error', async () => {
        const seen: Array<{ args: string[]; timeout: number; maxBuffer: number }> = [];
        const notARepo = Object.assign(new Error('Command failed'), { code: 128 });
        const exec: GitExec = (args, options, callback) => {
            seen.push({ args, timeout: options.timeout, maxBuffer: options.maxBuffer });
            callback(notARepo, '', 'fatal: not a git repository');
        };
        const out = await createGitRunner({ exec, startTurn: gitStartTurn })('/r', ['status'], { timeoutMs: 1234, maxBuffer: 99 });
        expect(seen).toEqual([{ args: ['-c', 'core.quotepath=false', 'status'], timeout: 1234, maxBuffer: 99 }]);
        expect(out).toEqual({ stderr: 'fatal: not a git repository', error: notARepo, failure: 'error' });
    });

    it('regression: an exec that throws is the run\'s failure (with the error), never a rejection', async () => {
        const boom = new Error('spawn EINVAL');
        const out = await createGitRunner({ exec: () => { throw boom; } })('/r', ['status']);
        expect(out).toEqual({ failure: 'error', error: boom });
    });
});
