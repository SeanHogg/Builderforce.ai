/** What a person does to a session: written by the host, kept as a step that can be taken back, and refused with the reason. */
import { describe, expect, it, vi } from 'vitest';
import type { SessionContents } from '@builderforce/creation-canvas-contract';
import { AGENT_WORLD_COPY_EN as copy } from '../agentWorldCopy';
import { areaOf, managedSessions } from './managedSessions.test-util';
import { problemText, stepText } from './sessionWords';
import type { SetAreaOutcome } from './worldSessions';
import {
    archiveSession, canChoose, chooseSession, deleteSession, editSession, finishResize, isManaged, mergeNow, settleHere, startSessionMerge, takeOffGround, undoStep,
} from './sessionActions';

const PLAN = { id: '1', title: 'Plan' };
const aimed = (x: number, y: number, w = 14, h = 10) => ({ area: { x, y, w, h }, refusal: null });
const read = async (sessions: ReturnType<typeof managedSessions>): Promise<ReadonlyMap<string, SessionContents>> =>
    new Map(await Promise.all(['1', '2'].map(async (id) => [id, (await sessions.manage.contents(id))!] as const)));

describe('a place', () => {
    it('regression: a new session is started where the outline is, and its handles are out at once', async () => {
        const sessions = managedSessions();
        expect(await settleHere(sessions, { kind: 'place', title: 'New', hue: 40 }, aimed(1, 2))).toBe(true);
        expect(sessions.manage.create).toHaveBeenCalledWith({ title: 'New', area: { x: 1, y: 2, w: 14, h: 10, hue: 40 } });
        expect(sessions.manage.desk.state.task).toEqual({ kind: 'resize', id: 'new', fresh: true });
    });

    it('regression: done with the size of one just placed opens its chat, and of any other does not', () => {
        const sessions = managedSessions();
        finishResize(sessions, { id: '2' });
        expect(sessions.manage.openChat).not.toHaveBeenCalled();
        finishResize(sessions, { id: '2', fresh: true });
        expect(sessions.manage.openChat).toHaveBeenCalledWith('2');
    });

    it('regression: a move is a step, and taking it back gives the ground back to the placement rule', async () => {
        const sessions = managedSessions(), { desk } = sessions.manage, { hue } = areaOf(sessions, '1');
        desk.start({ kind: 'move', id: '1' });
        expect(await settleHere(sessions, { kind: 'move', id: '1' }, aimed(3, 4))).toBe(true);
        expect(sessions.setArea).toHaveBeenCalledWith('1', { x: 3, y: 4, w: 14, h: 10, hue });
        expect(desk.state).toMatchObject({ task: null, steps: [{ kind: 'moved', id: '1', before: null }] });
        expect(await undoStep(sessions, desk.state.steps[0]!)).toBe(true);
        expect(sessions.setArea).toHaveBeenLastCalledWith('1', null);
        expect(desk.state.steps).toEqual([]);
    });

    it('regression: with its handles out it is moved while its size stays', async () => {
        const sessions = managedSessions(), { desk } = sessions.manage, { w, h } = areaOf(sessions, '1');
        await settleHere(sessions, { kind: 'resize', id: '1' }, aimed(3, 4, w, h));
        expect(desk.state.steps).toMatchObject([{ kind: 'moved' }]);
    });

    it('another size is a step of its own, and the handles stay out', async () => {
        const sessions = managedSessions(), { desk } = sessions.manage;
        desk.start({ kind: 'resize', id: '1' });
        await settleHere(sessions, { kind: 'resize', id: '1' }, aimed(3, 4, 20, 10));
        expect(desk.state).toMatchObject({ task: { kind: 'resize' }, steps: [{ kind: 'resized' }] });
    });

    it('regression: nothing is written where it may not stand, and what the host refuses is told and is no step', async () => {
        const sessions = managedSessions(), { desk } = sessions.manage;
        expect(await settleHere(sessions, { kind: 'move', id: '1' }, { ...aimed(0, 0), refusal: { reason: 'water' } })).toBe(false);
        expect(sessions.setArea).not.toHaveBeenCalled();
        sessions.setArea.mockResolvedValueOnce({ ok: false, reason: 'overlap', by: { id: '2', title: 'Launch' } });
        expect(await settleHere(sessions, { kind: 'move', id: '1' }, aimed(0, 0))).toBe(false);
        expect(desk.state).toMatchObject({ problem: { code: 'ground', why: { reason: 'overlap', name: 'Launch' } }, steps: [] });
    });

    it('regression: one taken off the ground can be put back', async () => {
        const sessions = managedSessions(), { desk } = sessions.manage;
        await takeOffGround(sessions, '1');
        expect(sessions.setArea).toHaveBeenCalledWith('1', { off: true });
        await undoStep(sessions, desk.state.steps[0]!);
        expect(sessions.setArea).toHaveBeenLastCalledWith('1', null);
    });
});

describe('a name and a colour', () => {
    it('are written only when they are new, and both are taken back as one step', async () => {
        const sessions = managedSessions(), { manage } = sessions, { hue, ...at } = areaOf(sessions, '1');
        await editSession(sessions, '1', { title: 'Plan', hue });
        expect(manage.rename).not.toHaveBeenCalled();
        expect(manage.desk.state.steps).toEqual([]);
        await editSession(sessions, '1', { title: 'Budget', hue: 99 });
        expect(manage.rename).toHaveBeenCalledWith('1', 'Budget');
        expect(sessions.setArea).toHaveBeenCalledWith('1', { ...at, hue: 99 });
        // The host lists it under its new name by now.
        const renamed = { ...sessions, list: sessions.list.map((entry) => (entry.id === '1' ? { ...entry, title: 'Budget' } : entry)) };
        await undoStep(renamed, manage.desk.state.steps[0]!);
        expect(manage.rename).toHaveBeenLastCalledWith('1', 'Plan');
        expect(sessions.setArea).toHaveBeenLastCalledWith('1', null);
    });

    it('regression: a session that had no name goes back to none, and its area is left alone', async () => {
        const sessions = managedSessions({ 1: { title: 'Untitled', unnamed: true } }), { manage } = sessions, { hue } = areaOf(sessions, '1');
        await editSession(sessions, '1', { title: 'Budget', hue });
        expect(manage.desk.state.steps).toEqual([{ kind: 'edited', id: '1', title: 'Budget', name: null }]);
        const named = { ...sessions, list: sessions.list.map((entry) => (entry.id === '1' ? { ...entry, title: 'Budget', unnamed: false } : entry)) };
        expect(await undoStep(named, manage.desk.state.steps[0]!)).toBe(true);
        expect(manage.rename).toHaveBeenLastCalledWith('1', null);
        expect(sessions.setArea).not.toHaveBeenCalled();
        expect(manage.desk.state.steps).toEqual([]);
    });

    it('regression: of a new colour alone, only the area is taken back', async () => {
        const sessions = managedSessions(), { manage } = sessions;
        await editSession(sessions, '1', { title: 'Plan', hue: 99 });
        expect(manage.desk.state.steps).toEqual([{ kind: 'edited', id: '1', title: 'Plan', before: null }]);
        await undoStep(sessions, manage.desk.state.steps[0]!);
        expect(manage.rename).not.toHaveBeenCalled();
        expect(sessions.setArea).toHaveBeenLastCalledWith('1', null);
    });

    it('regression: a colour that is taken back leaves the session where it went since, on the ground or off it', async () => {
        const undoneAt = async (stand: (area: ReturnType<typeof areaOf>) => object) => {
            const sessions = managedSessions(), { desk } = sessions.manage, area = areaOf(sessions, '1');
            await editSession(sessions, '1', { title: 'Plan', hue: 99 });
            sessions.setArea.mockClear();
            const since = { ...sessions, list: sessions.list.map((entry) => (entry.id === '1' ? { ...entry, stand: stand({ ...area, hue: 99 }) } : entry)) } as typeof sessions;
            expect(await undoStep(since, desk.state.steps[0]!)).toBe(true);
            expect(desk.state.steps).toEqual([]);
            return { area, written: sessions.setArea.mock.calls };
        };
        const moved = await undoneAt((area) => ({ on: 'ground', auto: false, area: { ...area, x: area.x + 30, w: area.w + 4 } }));
        expect(moved.written).toEqual([['1', { ...moved.area, x: moved.area.x + 30, w: moved.area.w + 4 }]]);
        expect((await undoneAt(() => ({ on: 'off' }))).written).toEqual([]);
        expect((await undoneAt((area) => ({ on: 'ground', auto: false, area }))).written).toEqual([['1', null]]);
    });

    it('regression: where the colour was refused, the step is the name alone', async () => {
        const sessions = managedSessions(), { manage } = sessions;
        sessions.setArea.mockResolvedValueOnce({ ok: false, reason: 'failed' });
        expect(await editSession(sessions, '1', { title: 'Budget', hue: 99 })).toBe(false);
        expect(manage.desk.state.steps).toEqual([{ kind: 'edited', id: '1', title: 'Budget', name: 'Plan' }]);
    });
});

describe('a session that goes', () => {
    it.each([
        ['archived', archiveSession, 'archive', 'unarchive'],
        ['deleted', deleteSession, 'remove', 'restore'],
    ] as const)('regression: one that is %s comes back by Undo', async (kind, act, out, back) => {
        const sessions = managedSessions(), { manage } = sessions;
        expect(await act(sessions, PLAN)).toBe(true);
        expect(manage[out]).toHaveBeenCalledWith('1');
        expect(manage.desk.state.steps).toEqual([{ kind, id: '1', title: 'Plan' }]);
        expect(await undoStep(sessions, manage.desk.state.steps[0]!)).toBe(true);
        expect(manage[back]).toHaveBeenCalledWith('1');
        expect(manage.desk.state.steps).toEqual([]);
    });

    it('regression: an Undo the host refuses stays to be tried again, with the reason', async () => {
        const sessions = managedSessions(), { manage } = sessions;
        await deleteSession(sessions, PLAN);
        manage.restore.mockResolvedValueOnce({ ok: false, reason: 'failed' });
        expect(await undoStep(sessions, manage.desk.state.steps[0]!)).toBe(false);
        expect(manage.desk.state).toMatchObject({ problem: { code: 'failed' }, steps: [{ kind: 'deleted' }] });
    });
});

it('regression: a World arranged like a file is one step, told by the file\'s name, which the host takes back', async () => {
    const sessions = managedSessions(), { desk } = sessions.manage, back = vi.fn().mockResolvedValueOnce({ ok: false, reason: 'session_changed' }).mockResolvedValue({ ok: true });
    const step = { kind: 'arranged', id: 'file:my-world', title: 'my-world', back } as const;
    desk.did(step);
    expect(stepText(step, copy)).toBe('Arranged the World like my-world.');
    expect(await undoStep(sessions, step)).toBe(false);
    expect(desk.state.steps).toEqual([step]);
    expect(await undoStep(sessions, step)).toBe(true);
    expect(back).toHaveBeenLastCalledWith(sessions);
    expect(desk.state.steps).toEqual([]);
});

describe('a merge', () => {
    it('regression: is asked for with what was read of both, and is one step back', async () => {
        const sessions = managedSessions(), { manage } = sessions;
        expect(await mergeNow(sessions, ['1', '2'], '2', await read(sessions))).toBe(true);
        expect(manage.merge).toHaveBeenCalledWith('1', expect.objectContaining({
            sourceSessionId: '2', keepNameOf: '2', stamps: { target: 'stamp-1', source: 'stamp-2' }, area: expect.objectContaining({ hue: areaOf(sessions, '2').hue }),
        }));
        expect(manage.desk.state.steps).toEqual([{ kind: 'merged', id: '1', title: 'Launch', mergeId: 'm1' }]);
        await undoStep(sessions, manage.desk.state.steps[0]!);
        expect(manage.unmerge).toHaveBeenCalledWith('1', 'm1');
    });

    it('regression: what was not read is not merged, and one that changed since says so', async () => {
        const sessions = managedSessions(), { manage } = sessions;
        expect(await mergeNow(sessions, ['1', '2'], '1', new Map())).toBe(false);
        expect(manage.merge).not.toHaveBeenCalled();
        manage.merge.mockResolvedValueOnce({ ok: false, reason: 'session_changed' });
        expect(await mergeNow(sessions, ['1', '2'], '1', await read(sessions))).toBe(false);
        expect(manage.desk.state).toMatchObject({ problem: { code: 'session_changed' }, steps: [] });
    });

    it('regression: refused by water or by a site, that is what is said, and nothing of an overlap', async () => {
        const sessions = managedSessions(), { manage } = sessions, { desk } = manage;
        const refusedBy = async (refusal: Extract<SetAreaOutcome, { ok: false }>) => {
            manage.merge.mockResolvedValueOnce(refusal);
            expect(await mergeNow(sessions, ['1', '2'], '1', await read(sessions))).toBe(false);
            return problemText(desk.state.problem!, copy);
        };
        expect(await refusedBy({ ok: false, reason: 'water' })).toBe(copy.groundWater);
        expect(await refusedBy({ ok: false, reason: 'site', id: 'make', site: 'town' })).toBe(copy.groundTown);
        expect(await refusedBy({ ok: false, reason: 'overlap', by: { id: '4', title: 'Budget' } })).toBe('Overlaps Budget');
    });

    it.each([
        ['an agent works in one', { 2: { running: true } }, 'session_running'],
        ['one may not be changed', { 2: { canEdit: false } }, 'session_not_active'],
        ['one is of this device alone', { 2: { onDevice: true } }, 'session_not_active'],
        ['one is off the ground', { 2: { stand: { on: 'off' as const } } }, 'noRoom'],
    ])('regression: is not begun when %s, and the reason is told', (_when, patch, code) => {
        const sessions = managedSessions(patch);
        expect(startSessionMerge(sessions, '1', '2')).toBe(false);
        expect(sessions.manage.desk.state).toMatchObject({ task: null, problem: { code } });
    });

    it('needs two sessions, and a host that can change them', () => {
        const sessions = managedSessions(), { manage: _manage, ...plain } = sessions;
        expect(startSessionMerge(sessions, '1', '1')).toBe(false);
        expect(isManaged(plain)).toBe(false);
        expect(startSessionMerge(plain, '1', '2')).toBe(false);
        expect(startSessionMerge(sessions, '1', '2')).toBe(true);
        expect(sessions.manage.desk.state.task).toEqual({ kind: 'merge', ids: ['1', '2'], keep: '1' });
    });
});

describe('a session that is chosen on the ground', () => {
    it('is entered, and the one the person is in is not entered again', () => {
        const sessions = managedSessions();
        expect([canChoose(sessions, '1'), canChoose(sessions, '2')]).toEqual([false, true]);
        chooseSession(sessions, '1');
        expect(sessions.enter).not.toHaveBeenCalled();
        chooseSession(sessions, '2');
        expect(sessions.enter).toHaveBeenCalledWith('2');
    });

    it('regression: is the second one of a merge that waits for it, also when the person is in it', () => {
        const sessions = managedSessions(), { desk } = sessions.manage;
        desk.start({ kind: 'pickMerge', id: '2' });
        expect([canChoose(sessions, '1'), canChoose(sessions, '2')]).toEqual([true, false]);
        chooseSession(sessions, '1');
        expect(sessions.enter).not.toHaveBeenCalled();
        expect(desk.state.task).toEqual({ kind: 'merge', ids: ['2', '1'], keep: '2' });
    });
});

it('two writes at once: the second is not done and is no step', async () => {
    const sessions = managedSessions(), { manage } = sessions;
    let finish: () => void = () => undefined;
    manage.archive.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve({ ok: true }); }));
    const first = archiveSession(sessions, PLAN);
    expect(await archiveSession(sessions, PLAN)).toBe(false);
    finish();
    expect(await first).toBe(true);
    expect(manage.archive).toHaveBeenCalledTimes(1);
    expect(vi.mocked(manage.archive).mock.calls).toEqual([['1']]);
});
