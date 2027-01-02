// @vitest-environment jsdom
/** The panel of a session: its one row of actions, its parts, the merge of two, its danger zone, and a place in numbers. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from '../agentWorldCopy';
import { areaOf, managedSessions } from './managedSessions.test-util';
import type { SessionTask } from './sessionDesk';
import { SessionPanel } from './SessionPanel';

afterEach(cleanup);

const DETAILS: SessionTask = { kind: 'details', id: '1', section: 'objects' };
function panel(task: SessionTask, patch?: Parameters<typeof managedSessions>[0]) {
    const sessions = managedSessions(patch), { manage } = sessions;
    manage.desk.start(task);
    render(<SessionPanel sessions={sessions} copy={copy} more={<p>What is next</p>} />);
    return { sessions, manage, desk: manage.desk };
}
const row = () => screen.getByTestId('session-actions');
const names = () => within(row()).getAllByRole('button').map((el) => el.getAttribute('aria-label') ?? el.textContent);
const act1 = (name: string) => within(row()).getByRole('button', { name });
/** A closed fold's own buttons are there, and not shown. */
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name, hidden: true });

describe('the row of actions', () => {
    it('regression: has the design\'s eight in their order, then Archive, and the open one is marked', async () => {
        panel(DETAILS);
        expect(names()).toEqual([
            copy.sessionActObjects, copy.sessionActAgents, copy.sessionActChat, copy.sessionActGo, copy.sessionActRename,
            copy.sessionActResize, copy.sessionActMove, copy.sessionActMerge, copy.sessionActArchive,
        ]);
        expect(row().querySelectorAll('[data-selected="true"]')).toHaveLength(1);
        await screen.findByText('Mail 1');
    });

    it('regression: each begins its task', async () => {
        const { desk, manage } = panel(DETAILS);
        for (const [name, task] of [
            [copy.sessionActRename, { kind: 'details', section: 'rename' }], [copy.sessionActMove, { kind: 'move' }], [copy.sessionActResize, { kind: 'resize' }],
            [copy.sessionActMerge, { kind: 'pickMerge' }], [copy.sessionActAgents, { kind: 'agents' }],
        ] as const) {
            act(() => desk.start(DETAILS));
            fireEvent.click(act1(name));
            expect(desk.state.task).toMatchObject({ id: '1', ...task });
        }
        act(() => desk.start(DETAILS));
        fireEvent.click(act1(copy.sessionActChat));
        expect(manage.openChat).toHaveBeenCalledWith('1');
        expect(desk.state.task).toBeNull();
    });

    it('regression: Archive archives the session, with a way back; one of this device alone has neither that nor Merge', async () => {
        const { desk, manage } = panel(DETAILS);
        fireEvent.click(act1(copy.sessionActArchive));
        await waitFor(() => expect(desk.state.steps).toEqual([{ kind: 'archived', id: '1', title: 'Plan' }]));
        expect(manage.archive).toHaveBeenCalledWith('1');
        cleanup();
        panel(DETAILS, { 1: { onDevice: true } });
        expect(names()).not.toContain(copy.sessionActArchive);
        expect(names()).not.toContain(copy.sessionActMerge);
        await screen.findByText('Mail 1');
    });

    it('a session the person may only look at is not changed', async () => {
        panel(DETAILS, { 1: { canEdit: false } });
        for (const name of [copy.sessionActRename, copy.sessionActResize, copy.sessionActMove]) {
            const el = act1(name) as HTMLButtonElement;
            expect(el.disabled || el.getAttribute('aria-disabled') === 'true').toBe(true);
        }
        expect(names()).not.toContain(copy.sessionActArchive);
        expect(screen.queryByText(copy.dangerZone)).toBeNull();
        await screen.findByText('Mail 1');
    });
});

describe('what is in a session', () => {
    it('regression: lists its objects with a way to each, and what the host has to say of the entered one', async () => {
        const { sessions, desk } = panel(DETAILS);
        fireEvent.click(await screen.findByRole('button', { name: 'Mail 1' }));
        expect(sessions.manage.openObject).toHaveBeenCalledWith('1', 'mail-1');
        act(() => desk.start(DETAILS));
        expect(screen.getByText('What is next')).toBeTruthy();
        act(() => desk.start({ ...DETAILS, id: '2' }));
        expect(screen.queryByText('What is next')).toBeNull();
        await screen.findByText('Mail 2');
    });

    it('one that could not be read says so, and is read again when it is asked for', async () => {
        const sessions = managedSessions();
        sessions.manage.contents.mockResolvedValueOnce(null);
        sessions.manage.desk.start(DETAILS);
        render(<SessionPanel sessions={sessions} copy={copy} />);
        fireEvent.click(await screen.findByRole('button', { name: copy.sessionRetry }));
        expect(await screen.findByText('Mail 1')).toBeTruthy();
    });
});

describe('a name', () => {
    it('regression: a new session is named first and then looks for its place; one without a name does not', () => {
        const { desk } = panel({ kind: 'name' }), field = screen.getByLabelText<HTMLInputElement>(copy.sessionName);
        expect(document.activeElement).toBe(field);
        fireEvent.click(button(copy.sessionChoosePlace));
        expect(desk.state.task).toEqual({ kind: 'name' });
        fireEvent.change(field, { target: { value: '  Budget ' } });
        fireEvent.click(button(copy.sessionChoosePlace));
        expect(desk.state.task).toMatchObject({ kind: 'place', title: 'Budget' });
    });

    it('one of a session is saved', async () => {
        const { manage } = panel({ kind: 'details', id: '2', section: 'rename' });
        fireEvent.change(screen.getByLabelText(copy.sessionName), { target: { value: 'Go' } });
        fireEvent.click(button(copy.sessionSave));
        await waitFor(() => expect(manage.rename).toHaveBeenCalledWith('2', 'Go'));
        await screen.findByText('Mail 2');
    });
});

describe('merging', () => {
    it('regression: the second session is chosen by its name, and nothing changes before the person says so', async () => {
        const { desk, manage } = panel({ kind: 'pickMerge', id: '1' });
        expect(screen.queryByRole('button', { name: 'Old' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Launch' }));
        expect(desk.state.task).toEqual({ kind: 'merge', ids: ['1', '2'], keep: '1' });
        await screen.findByText(copy.sessionMergeOutline);
        expect(manage.merge).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('radio', { name: 'Launch' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Merge into Launch' }));
        await waitFor(() => expect(manage.merge).toHaveBeenCalledWith('1', expect.objectContaining({ sourceSessionId: '2', keepNameOf: '2' })));
        await waitFor(() => expect(desk.state.task).toBeNull());
    });

    it('regression: says who will not see the merged session, and what stays with the archived one', async () => {
        const { manage } = panel({ kind: 'merge', ids: ['1', '2'], keep: '1' });
        await screen.findByText('Will not see the merged session (2): Bob. Nobody is added to it.');
        expect(screen.getByText(copy.sessionMergeStaysBehind)).toBeTruthy();
        expect(manage.merge).not.toHaveBeenCalled();
    });

    it('regression: one that changed since it was read is read again before the two can be merged', async () => {
        const { manage } = panel({ kind: 'merge', ids: ['1', '2'], keep: '1' });
        manage.merge.mockResolvedValueOnce({ ok: false, reason: 'session_changed' });
        await screen.findByText(copy.sessionMergeOutline);
        fireEvent.click(screen.getByRole('button', { name: 'Merge into Plan' }));
        expect((await screen.findByRole('alert')).textContent).toBe(copy.sessionChanged);
        const before = manage.contents.mock.calls.length;
        fireEvent.click(screen.getByRole('button', { name: copy.sessionRetry }));
        await waitFor(() => expect(manage.contents.mock.calls.length).toBe(before + 2));
        expect(await screen.findByRole('button', { name: 'Merge into Plan' })).toBeTruthy();
        await screen.findByText(copy.sessionMergeOutline);
    });
});

describe('the danger zone', () => {
    it('regression: is folded until it is opened', async () => {
        panel(DETAILS);
        expect(screen.getByText(copy.dangerZone).closest('details')!.open).toBe(false);
        await screen.findByText('Mail 1');
    });

    it('regression: a session is taken off the ground after a question, and nothing in it is deleted', async () => {
        const { sessions, desk, manage } = panel(DETAILS);
        fireEvent.click(button(copy.sessionTakeOff));
        expect(sessions.setArea).not.toHaveBeenCalled();
        fireEvent.click(button(copy.sessionTakeOff));
        await waitFor(() => expect(desk.state.steps).toMatchObject([{ kind: 'takenOff', id: '1' }]));
        expect(sessions.setArea).toHaveBeenCalledWith('1', { off: true });
        expect(manage.remove).not.toHaveBeenCalled();
    });

    it('regression: deleting tells what goes and takes the session\'s name, typed', async () => {
        const { desk, manage } = panel({ kind: 'details', id: '1', section: 'delete' });
        expect(await screen.findByText('Objects: 1. Mail 1')).toBeTruthy();
        expect(screen.getByText('Connections: 2')).toBeTruthy();
        const field = screen.getByLabelText('Type Plan to confirm');
        fireEvent.change(field, { target: { value: 'Pla' } });
        expect(button(copy.sessionDelete).disabled).toBe(true);
        fireEvent.change(field, { target: { value: 'plan' } });
        expect(button(copy.sessionDelete).disabled).toBe(false);
        fireEvent.click(button(copy.sessionDelete));
        await waitFor(() => expect(desk.state.steps).toEqual([{ kind: 'deleted', id: '1', title: 'Plan' }]));
        expect(manage.remove).toHaveBeenCalledWith('1');
    });

    it('regression: while agents run it cannot be deleted, and says why', async () => {
        panel({ kind: 'details', id: '1', section: 'delete' }, { 1: { running: true } });
        expect((await screen.findByRole('alert')).textContent).toBe(copy.sessionDeleteBusy);
        expect(screen.getByLabelText<HTMLInputElement>('Type Plan to confirm').disabled).toBe(true);
        expect(button(copy.sessionDelete).disabled).toBe(true);
    });
});

describe('a place in numbers, without a 3D ground', () => {
    it('regression: begins on a spot that fits, and starts the session there', async () => {
        const { manage, desk } = panel({ kind: 'place', title: 'New', hue: 40 });
        expect((await screen.findByRole('status')).textContent).toContain(copy.sessionFits);
        const { x, y } = desk.aim!.area;
        fireEvent.click(button(copy.sessionPlaceHere));
        await waitFor(() => expect(manage.create).toHaveBeenCalledWith({ title: 'New', area: { x, y, w: 14, h: 10, hue: 40 } }));
    });

    it.each(['move', 'resize'] as const)('regression: a session that stands between whole units can be placed as it is, and by a typed number (%s)', async (kind) => {
        const { x, y } = areaOf(managedSessions(), '1'), area = { x: Math.floor(x) + 0.37, y: Math.floor(y) + 0.02, w: 14.25, h: 10.61, hue: 40 };
        const { sessions, desk } = panel({ kind, id: '1' }, { 1: { stand: { on: 'ground', auto: false, area } } });
        await screen.findByRole('status');
        expect(screen.getAllByRole<HTMLInputElement>('spinbutton').map((field) => field.checkValidity())).toEqual([true, true, true, true]);
        fireEvent.click(button(copy.sessionPlaceHere));
        await waitFor(() => expect(sessions.setArea).toHaveBeenLastCalledWith('1', area));
        await waitFor(() => expect(desk.state.busy).toBe(false));
        cleanup();

        const again = panel({ kind, id: '1' }, { 1: { stand: { on: 'ground', auto: false, area } } });
        await screen.findByRole('status');
        fireEvent.change(screen.getByLabelText(copy.sessionWidth), { target: { value: '13.5' } });
        fireEvent.click(button(copy.sessionPlaceHere));
        await waitFor(() => expect(again.sessions.setArea).toHaveBeenLastCalledWith('1', { ...area, w: 13.5 }));
    });

    it('regression: over another session it says so, cannot be placed, and offers the nearest open ground', async () => {
        const { sessions, desk } = panel({ kind: 'move', id: '1' }), other = areaOf(sessions, '2'), from = areaOf(sessions, '1');
        const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
        await screen.findByRole('status');
        // The fields count from the edge of the world, so they go by as much as the sessions are apart.
        fireEvent.change(field(copy.sessionWest), { target: { value: String(Number(field(copy.sessionWest).value) + other.x - from.x) } });
        fireEvent.change(field(copy.sessionNorth), { target: { value: String(Number(field(copy.sessionNorth).value) + other.y - from.y) } });
        expect(screen.getByRole('status').textContent).toBe('Overlaps Launch');
        expect(button(copy.sessionPlaceHere).disabled).toBe(true);
        fireEvent.click(button(copy.sessionNearest));
        expect(desk.aim?.refusal).toBeNull();
        expect(button(copy.sessionPlaceHere).disabled).toBe(false);
    });
});
