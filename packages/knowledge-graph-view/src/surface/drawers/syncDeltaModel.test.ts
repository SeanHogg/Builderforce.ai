import { describe, expect, it } from 'vitest';
import { deltaFeed, pendingCount, sourceAction, sourceNote, splitSkipped, type SourceRow } from './syncDeltaModel';

const commit = (sha: string, at: string, refs: string[] = ['a']) => ({ sha, title: `t ${sha}`, at, refs });

describe('deltaFeed', () => {
    it('lists newest first and marks commits after the last review as pending', () => {
        const rows = deltaFeed([commit('a', '2026-01-01T00:00:00Z'), commit('c', '2026-01-03T00:00:00Z', ['x', 'y']), commit('b', '2026-01-02T00:00:00Z')], '2026-01-02T00:00:00Z');
        expect(rows.map((r) => [r.sha, r.state])).toEqual([['c', 'pending'], ['b', 'applied'], ['a', 'applied']]);
        expect(rows[0]!.files).toBe(2);
        expect(pendingCount(rows)).toBe(1);
    });
    it('calls nothing applied when no review time is known, and caps the list', () => {
        const many = Array.from({ length: 20 }, (_, i) => commit(String(i), `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`));
        const rows = deltaFeed(many, undefined);
        expect(rows).toHaveLength(8);
        expect(rows.every((r) => r.state === 'pending')).toBe(true);
    });
    it('carries the author only when the host gave one', () => {
        const rows = deltaFeed([{ ...commit('a', '2026-01-01T00:00:00Z'), author: 'Sean' }, commit('b', '2026-01-02T00:00:00Z')], undefined);
        expect(rows.find((r) => r.sha === 'a')!.author).toBe('Sean');
        expect(rows.find((r) => r.sha === 'b')).not.toHaveProperty('author');
    });
});

describe('deltaFeed across timezones', () => {
    it('orders and splits by instant, not by the text of the timestamp', () => {
        // 10:00+05:00 is 05:00Z, EARLIER than 08:00Z although its text sorts later.
        const rows = deltaFeed([commit('early', '2026-01-02T10:00:00+05:00'), commit('late', '2026-01-02T08:00:00Z')], '2026-01-02T06:00:00Z');
        expect(rows.map((r) => r.sha)).toEqual(['late', 'early']);
        expect(rows.map((r) => r.state)).toEqual(['pending', 'applied']);
    });
});

describe('splitSkipped', () => {
    it('separates the folders the walk never read from the skipped files', () => {
        const out = splitSkipped([
            { path: 'big.json', bytes: 9, reason: 'too-large' },
            { path: 'vendored', reason: 'nested-checkout' },
            { path: 'x.local', reason: 'local-state' },
            { path: '_a_src', reason: 'vendored-src' },
            { path: '.worktrees', reason: 'worktrees' },
        ]);
        expect(out.files.map((f) => f.path)).toEqual(['big.json']);
        expect(out.folders.map((f) => f.kind)).toEqual(['nested', 'local', 'vendored', 'worktrees']);
    });
});


describe('sourceAction', () => {
    it('offers set-up only where a source is not collected', () => {
        expect(sourceAction({ id: 'coverage', state: 'absent' }, false, false)).toMatchObject({ kind: 'compose', label: 'actionSetUpV8' });
        expect(sourceAction({ id: 'coverage', state: 'collected' }, false, false)).toEqual({ kind: 'none' });
        expect(sourceAction({ id: 'openapi', state: 'estimated' }, false, false)).toMatchObject({ kind: 'panel', panel: 'api' });
        expect(sourceAction({ id: 'code', state: 'absent' }, false, false)).toEqual({ kind: 'none' });
    });

    describe('the traces row (the host records them)', () => {
        const act = (row: Omit<SourceRow, 'id'>, canRecord = true, canStop = true) => sourceAction({ id: 'traces', ...row }, canRecord, canStop);
        it('offers Turn on when nothing is recorded, and Record again once something is', () => {
            expect(act({ state: 'absent' })).toEqual({ kind: 'record', label: 'actionTurnOn' });
            expect(act({ state: 'absent', unparsed: 0 })).toEqual({ kind: 'record', label: 'actionTurnOn' });
            expect(act({ state: 'collected', runs: 2 })).toEqual({ kind: 'record', label: 'actionRecordAgain' });
        });
        it('offers Stop while recording, and nothing when the host cannot stop', () => {
            expect(act({ state: 'absent', recording: true })).toEqual({ kind: 'stop', label: 'actionStop' });
            expect(act({ state: 'collected', runs: 1, recording: true })).toEqual({ kind: 'stop', label: 'actionStop' });
            expect(act({ state: 'absent', recording: true }, true, false)).toEqual({ kind: 'none' });
        });
        it('offers Try again after tests that wrote nothing or a recording that did not start', () => {
            expect(act({ state: 'absent', lastRecording: { at: 'x', exitCode: 1 } })).toEqual({ kind: 'record', label: 'actionTryAgain' });
            expect(act({ state: 'absent', lastRecording: { at: 'x', problem: 'failed-to-start' } })).toEqual({ kind: 'record', label: 'actionTryAgain' });
        });
        it('offers Try again after a refusal (the person may have fixed it) and Record again over unreadable files', () => {
            expect(act({ state: 'absent', lastRecording: { at: 'x', problem: 'no-tests' } })).toEqual({ kind: 'record', label: 'actionTryAgain' });
            expect(act({ state: 'absent', lastRecording: { at: 'x', problem: 'unsupported-runner', runner: 'jest' } })).toEqual({ kind: 'record', label: 'actionTryAgain' });
            expect(act({ state: 'absent', lastRecording: { at: 'x', problem: 'dependencies-missing', runner: 'vitest' } })).toEqual({ kind: 'record', label: 'actionTryAgain' });
            expect(act({ state: 'absent', unparsed: 4 })).toEqual({ kind: 'record', label: 'actionRecordAgain' });
        });
        it('has no button when the source cannot record (the browser)', () => {
            expect(act({ state: 'absent' }, false)).toEqual({ kind: 'none' });
            expect(act({ state: 'collected', runs: 1 }, false)).toEqual({ kind: 'none' });
        });
    });
});

describe('sourceNote', () => {
    const t = {
        tracesRunsOne: 'one {count} {when}', tracesRunsOther: 'many {count} {when}', tracesUnparsed: 'unread {count}', tracesRecording: 'recording',
        tracesNoTests: 'no tests', tracesUnsupportedRunner: 'no jest', tracesFailedToStart: 'not started', tracesDependenciesMissing: 'install', tracesNoTraces: 'no traces {code}', tracesNoNewTraces: 'no new traces {code}', tracesDesktopOnly: 'desktop',
    };
    it('words the traces row from its runs, newest run and unreadable lines', () => {
        expect(sourceNote({ id: 'traces', state: 'collected', runs: 1, latest: '2026-11-27T10:00:00Z' }, t, true)).toMatch(/^one 1 .*2026/);
        expect(sourceNote({ id: 'traces', state: 'collected', runs: 3, latest: '2026-11-27T10:00:00Z' }, t, true)).toMatch(/^many 3 /);
        expect(sourceNote({ id: 'traces', state: 'absent', unparsed: 7 }, t, true)).toBe('unread 7');
        expect(sourceNote({ id: 'traces', state: 'absent' }, t, true)).toBeUndefined();
    });
    it('says it is recording, over everything else on the row', () => {
        expect(sourceNote({ id: 'traces', state: 'absent', recording: true }, t, true)).toBe('recording');
        expect(sourceNote({ id: 'traces', state: 'collected', runs: 3, recording: true }, t, true)).toBe('recording');
    });
    it('says why the last recording left the row empty', () => {
        expect(sourceNote({ id: 'traces', state: 'absent', lastRecording: { at: 'x', problem: 'no-tests' } }, t, true)).toBe('no tests');
        expect(sourceNote({ id: 'traces', state: 'absent', lastRecording: { at: 'x', problem: 'unsupported-runner' } }, t, true)).toBe('no jest');
        expect(sourceNote({ id: 'traces', state: 'absent', lastRecording: { at: 'x', problem: 'failed-to-start' } }, t, true)).toBe('not started');
        expect(sourceNote({ id: 'traces', state: 'absent', lastRecording: { at: 'x', problem: 'dependencies-missing' } }, t, true)).toBe('install');
        expect(sourceNote({ id: 'traces', state: 'absent', lastRecording: { at: 'x', exitCode: 2 } }, t, true)).toBe('no traces 2');
        // The runs read from disk win once traces are there, whatever the last exit code.
        expect(sourceNote({ id: 'traces', state: 'collected', runs: 1, latest: '2026-11-27T10:00:00Z', lastRecording: { at: 'x', exitCode: 1 } }, t, true)).toMatch(/^one 1/);
    });
    it('over collected traces, still says the last recording\'s problem, or that a newer failed run added nothing', () => {
        const collected = { id: 'traces' as const, state: 'collected' as const, runs: 2, latest: '2026-11-27T10:00:00Z' };
        expect(sourceNote({ ...collected, lastRecording: { at: '2026-11-28T10:00:00Z', problem: 'dependencies-missing' } }, t, true)).toBe('install');
        expect(sourceNote({ ...collected, lastRecording: { at: '2026-11-28T10:00:00Z', exitCode: 1 } }, t, true)).toBe('no new traces 1');
        // A passing run, or one older than the newest trace, leaves the runs line.
        expect(sourceNote({ ...collected, lastRecording: { at: '2026-11-28T10:00:00Z', exitCode: 0 } }, t, true)).toMatch(/^many 2/);
        expect(sourceNote({ ...collected, lastRecording: { at: '2026-11-26T10:00:00Z', exitCode: 1 } }, t, true)).toMatch(/^many 2/);
    });
    it('says traces are recorded from the desktop app when the source cannot record', () => {
        expect(sourceNote({ id: 'traces', state: 'absent' }, t, false)).toBe('desktop');
        expect(sourceNote({ id: 'traces', state: 'absent', unparsed: 7 }, t, false)).toBe('unread 7');
        expect(sourceNote({ id: 'traces', state: 'collected', runs: 3, latest: '2026-11-27T10:00:00Z' }, t, false)).toMatch(/^many 3 /);
    });
    it('leaves any other row its host note', () => {
        expect(sourceNote({ id: 'coverage', state: 'estimated', note: 'from tests' }, t, true)).toBe('from tests');
    });
});
