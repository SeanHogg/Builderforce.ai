// @vitest-environment jsdom
/** Session details in the one left panel, and what is asked of a session and answered elsewhere in the shell. */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { answered, managedSessions } from './sessions/managedSessions.test-util';
import type { WorldSessions } from './sessions/worldSessions';
import { useSessionAsks, useSessionDetails, type SessionDetailsInputs } from './useSessionDetails';

const details = (sessions: WorldSessions | undefined, over: Partial<SessionDetailsInputs> = {}) =>
    renderHook((props: SessionDetailsInputs) => useSessionDetails(props), { initialProps: { session: { name: 'Plan', details: <p>phase</p> }, sessions, copy, openedTitle: undefined, ...over } });

describe('the details of a session', () => {
    it('regression: open and close from the session\'s name, for the session the person is in', () => {
        const sessions = managedSessions(), { result } = details(sessions);
        expect(result.current.view).toBeUndefined();
        act(() => result.current.toggle!());
        expect(result.current).toMatchObject({ view: { title: 'Plan' }, shows: 'session:1' });
        act(() => result.current.toggle!());
        expect(result.current.view).toBeUndefined();
    });

    it('a host that changes nothing still shows what it says of the session', () => {
        const { result } = details(undefined);
        act(() => result.current.toggle!());
        expect(result.current).toMatchObject({ view: { title: copy.sessionDetails }, shows: 'details' });
        expect(details(undefined, { session: { name: 'Plan' } }).result.current.toggle).toBeUndefined();
    });

    it('regression: a place is asked for in the panel only while no ground is there to point at', () => {
        const sessions = managedSessions(), { desk } = sessions.manage, { result } = details(sessions);
        act(() => desk.start({ kind: 'move', id: '2' }));
        expect(result.current.view?.title).toBe('Launch');
        let gone: () => void = () => undefined;
        act(() => { gone = desk.showGround(); });
        expect(result.current.view).toBeUndefined();
        act(() => gone());
        expect(result.current.view?.title).toBe('Launch');
    });

    it('regression: what the person opens next takes the panel over, and what was begun is put away', () => {
        const sessions = managedSessions(), { desk } = sessions.manage, { rerender } = details(sessions);
        act(() => desk.start({ kind: 'name' }));
        rerender({ session: { name: 'Plan' }, sessions, copy, openedTitle: 'Mail' });
        expect(desk.state.task).toBeNull();
    });

    it('regression: what was done is told with its Undo before what the host tells', async () => {
        const sessions = managedSessions(), { desk } = sessions.manage, { result } = details(sessions), host = [{ id: 'h', tone: 'info' as const, text: 'Host', actions: [] }];
        expect(result.current.notices(host)).toBe(host);
        act(() => desk.did({ kind: 'deleted', id: '2', title: 'Launch' }));
        const [step, next] = result.current.notices(host);
        expect([step!.text, next!.id]).toEqual(['Deleted Launch. Undo brings it back.', 'h']);
        await act(async () => { step!.actions!.find(({ id }) => id === 'undo')!.run(); await answered(); });
        expect(sessions.manage.restore).toHaveBeenCalledWith('2');
        expect(result.current.notices(host)).toBe(host);
    });

    it('regression: a World that closes puts away what was only begun, and keeps what can be taken back', async () => {
        const sessions = managedSessions(), { desk } = sessions.manage, { unmount } = details(sessions);
        act(() => { desk.did({ kind: 'deleted', id: '2', title: 'Launch' }); desk.start({ kind: 'name' }); });
        unmount();
        await answered();
        expect(desk.state.task).toBeNull();
        expect(desk.state.steps).toHaveLength(1);
    });
});

describe('what is asked of a session', () => {
    const asks = (sessions: WorldSessions) => {
        const show = { agents: vi.fn(), ground: vi.fn() };
        return { show, ...renderHook((props: { sessions: WorldSessions }) => useSessionAsks(props.sessions, show), { initialProps: { sessions } }) };
    };

    it('regression: another session\'s agents are shown once the person is in it', () => {
        const sessions = managedSessions(), { desk } = sessions.manage, { show, rerender } = asks(sessions);
        act(() => desk.start({ kind: 'agents', id: '2' }));
        expect(sessions.enter).toHaveBeenCalledWith('2');
        expect(show.agents).not.toHaveBeenCalled();
        rerender({ sessions: { ...sessions, entered: '2' } });
        expect(show.agents).toHaveBeenCalledTimes(1);
        expect(desk.state.task).toBeNull();
    });

    it('regression: the ground is uncovered when a place is to be pointed at there', () => {
        const sessions = managedSessions(), { desk } = sessions.manage, { show } = asks(sessions);
        act(() => desk.start({ kind: 'move', id: '1' }));
        expect(show.ground).not.toHaveBeenCalled();
        act(() => { desk.showGround(); });
        expect(show.ground).toHaveBeenCalledTimes(1);
    });

    it('regression: the ground is uncovered when Build starts, with no session to ask about too', () => {
        const show = { agents: vi.fn(), ground: vi.fn() };
        const { rerender } = renderHook(({ building }: { building: boolean }) => useSessionAsks(undefined, show, building), { initialProps: { building: false } });
        expect(show.ground).not.toHaveBeenCalled();
        rerender({ building: true });
        rerender({ building: true });
        expect(show.ground).toHaveBeenCalledTimes(1);
    });
});
