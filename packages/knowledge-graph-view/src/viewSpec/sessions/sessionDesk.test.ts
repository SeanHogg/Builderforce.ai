import { describe, expect, it, vi } from 'vitest';
import { SessionDesk, isGroundTask, isSessionGone, type SessionStep } from './sessionDesk';
import { answered } from './managedSessions.test-util';

const aim = { area: { x: 0, y: 0, w: 14, h: 10 }, refusal: null };
const moved = (id: string): SessionStep => ({ kind: 'moved', id, title: id, before: null });

describe('the session desk', () => {
    it('a task takes the place of the one under way, and its outline and problem go with it', () => {
        const desk = new SessionDesk();
        desk.start({ kind: 'move', id: 'a' });
        desk.point(aim);
        desk.report({ code: 'noRoom' });
        desk.start({ kind: 'resize', id: 'a' });
        expect(desk.state).toMatchObject({ task: { kind: 'resize', id: 'a' }, problem: null });
        expect(desk.aim).toBeNull();
        desk.stop();
        expect(desk.state.task).toBeNull();
    });

    it('regression: while the host writes nothing else is written or begun', async () => {
        const desk = new SessionDesk();
        let finish: (value: string) => void = () => undefined;
        const first = desk.write(() => new Promise<string>((resolve) => { finish = resolve; }));
        const second = vi.fn(async () => 'second');
        desk.start({ kind: 'name' });
        expect(await desk.write(second)).toBeNull();
        expect(second).not.toHaveBeenCalled();
        expect(desk.state).toMatchObject({ busy: true, task: null });
        finish('first');
        expect(await first).toBe('first');
        expect(desk.state.busy).toBe(false);
    });

    it('a write that fails leaves the desk free', async () => {
        const desk = new SessionDesk(), failure = new Error('offline');
        await expect(desk.write(() => Promise.reject(failure))).rejects.toBe(failure);
        expect(desk.state.busy).toBe(false);
    });

    it('regression: the outline that follows the pointer tells its own listeners only', () => {
        const desk = new SessionDesk(), render = vi.fn(), repaint = vi.fn();
        desk.subscribe(render);
        const leave = desk.subscribeAim(repaint);
        desk.point(aim);
        desk.point(aim);
        expect(render).not.toHaveBeenCalled();
        expect(repaint).toHaveBeenCalledOnce();
        leave();
        desk.point(null);
        expect(repaint).toHaveBeenCalledOnce();
    });

    it('steps are taken back from the last one, and the one before is not told again', () => {
        const desk = new SessionDesk(), first = moved('a'), second = moved('b');
        desk.did(first);
        desk.did(second);
        expect(desk.state).toMatchObject({ steps: [first, second], told: true });
        desk.undone(second);
        expect(desk.state).toMatchObject({ steps: [first], told: false });
    });

    it('keeps no more steps than anybody takes back', () => {
        const desk = new SessionDesk();
        for (let i = 0; i < 40; i += 1) desk.did(moved(String(i)));
        expect(desk.state.steps).toHaveLength(30);
        expect(desk.state.steps.at(-1)).toMatchObject({ id: '39' });
    });

    it('a ground shows the tasks until the last one is gone', () => {
        const desk = new SessionDesk(), first = desk.showGround(), second = desk.showGround();
        first();
        expect(desk.state.ground).toBe(true);
        second();
        expect(desk.state.ground).toBe(false);
    });

    it('regression: what was only begun is put away with the last World, but not on the way from one to the next', async () => {
        const desk = new SessionDesk(), first = desk.join();
        desk.start({ kind: 'move', id: 'a' });
        first();
        const next = desk.join();
        await answered();
        expect(desk.state.task).toMatchObject({ kind: 'move' });
        next();
        await answered();
        expect(desk.state.task).toBeNull();
    });
});

it('only placing, moving and resizing are done on the ground', () => {
    expect([{ kind: 'place', title: 'a', hue: 1 }, { kind: 'move', id: 'a' }, { kind: 'resize', id: 'a' }].every((task) => isGroundTask(task as never))).toBe(true);
    expect([null, { kind: 'name' }, { kind: 'pickMerge', id: 'a' }].some((task) => isGroundTask(task as never))).toBe(false);
});

it('regression: a step the desk let go of for newer ones was not taken back', () => {
    const desk = new SessionDesk(), old = moved('a'), last = moved('z');
    for (const step of [old, ...Array.from({ length: 30 }, (_, i) => moved(`b${i}`)), last]) desk.did(step);
    desk.undone(last);
    expect(desk.state.steps).not.toContain(old);
    expect([desk.isTakenBack(old), desk.isTakenBack(last)]).toEqual([false, true]);
});

it('regression: a session that was archived or deleted is gone, and is back once that is taken back', () => {
    const desk = new SessionDesk(), step: SessionStep = { kind: 'archived', id: 'a', title: 'A' };
    desk.did(moved('b'));
    desk.did(step);
    expect([isSessionGone(desk.state.steps, 'a'), isSessionGone(desk.state.steps, 'b'), isSessionGone(desk.state.steps, undefined)]).toEqual([true, false, false]);
    desk.undone(step);
    expect(isSessionGone(desk.state.steps, 'a')).toBe(false);
    desk.did({ kind: 'deleted', id: 'a', title: 'A' });
    expect(isSessionGone(desk.state.steps, 'a')).toBe(true);
});
