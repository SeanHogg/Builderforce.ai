// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { laySessions } from '../../stage/world/sessions/sessionGround';
import { AGENT_WORLD_COPY_EN as copy } from '../agentWorldCopy';
import { AgentWorldSurface } from '../AgentWorldSurface';
import { managedSessions } from './managedSessions.test-util';
import { SessionList } from './SessionList';
import type { WorldSessions } from './worldSessions';

afterEach(cleanup);

const row = (id: string, title: string, worldArea: { off: true } | null = null) =>
    ({ id, title, createdAt: `2027-01-0${id}`, worldArea, objectCount: 3, extent: null, needsYou: 0, running: false, canEdit: true });
const sessions = (enter: (id: string) => void): WorldSessions => ({
    list: laySessions([row('1', 'Plan'), row('2', 'Launch'), row('3', 'Old', { off: true })]), entered: '1', taken: [], enter,
    setArea: () => Promise.resolve({ ok: true }),
});

describe('the sessions as a list', () => {
    it('regression: every session is there, on the ground or off it, and a row enters its session', () => {
        const enter = vi.fn();
        render(<SessionList sessions={sessions(enter)} copy={copy} />);
        expect(screen.getByRole('region', { name: copy.sessionsOnGround }).querySelectorAll('button')).toHaveLength(2);
        expect(screen.getByRole('region', { name: copy.sessionsOffGround }).querySelectorAll('button')).toHaveLength(1);
        fireEvent.click(screen.getByRole('button', { name: /Launch/ }));
        expect(enter).toHaveBeenCalledWith('2');
    });

    it('regression: in the empty lot without 3D the list speaks the host\'s language', () => {
        const view = render(<AgentWorldSurface site={{ status: 'idle' }} sessions={sessions(vi.fn())} copy={{ sessionsOnGround: 'Sur la carte', sessionObjects: '{n} objets' }} />);
        const lot = within(view.container.querySelector<HTMLElement>('.aw-empty-lot')!);
        expect(lot.getByRole('region', { name: 'Sur la carte' }).textContent).toContain('3 objets');
        expect(lot.queryByRole('region', { name: copy.sessionsOnGround })).toBeNull();
    });

    it('regression: the session the person is in says so, and is not entered again', () => {
        const enter = vi.fn();
        render(<SessionList sessions={sessions(enter)} copy={copy} />);
        const here = screen.getByRole('button', { name: /Plan/ });
        expect(here.getAttribute('aria-current')).toBe('true');
        fireEvent.click(here);
        expect(enter).not.toHaveBeenCalled();
    });

    it('a host that changes nothing offers no change', () => {
        render(<SessionList sessions={sessions(vi.fn())} copy={copy} />);
        expect(screen.queryByRole('button', { name: copy.sessionNew })).toBeNull();
        expect(screen.queryByRole('checkbox')).toBeNull();
    });
});

describe('the list of a host that lets its sessions be changed', () => {
    const list = (managed = managedSessions()) => { render(<SessionList sessions={managed} copy={copy} />); return managed; };
    const pick = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name: `Select ${name}` }));

    it('regression: one is started from it, and the details of each are opened from its row', () => {
        const { desk } = list().manage;
        fireEvent.click(screen.getByRole('button', { name: copy.sessionNew }));
        expect(desk.state.task).toEqual({ kind: 'name' });
        fireEvent.click(screen.getByRole('button', { name: 'Details of Old' }));
        expect(desk.state.task).toEqual({ kind: 'details', id: '3', section: 'objects' });
    });

    it('regression: two that are selected are merged; one that is off the ground cannot be selected', () => {
        const { desk } = list().manage;
        expect(screen.getAllByRole('checkbox')).toHaveLength(2);
        pick('Launch');
        expect(screen.getByRole<HTMLButtonElement>('button', { name: copy.sessionMergeSelected }).disabled).toBe(true);
        pick('Plan');
        fireEvent.click(screen.getByRole('button', { name: copy.sessionMergeSelected }));
        expect(desk.state.task).toEqual({ kind: 'merge', ids: ['2', '1'], keep: '2' });
        expect(screen.queryByRole('button', { name: copy.sessionMergeSelected })).toBeNull();
    });

    it('regression: the last thing done is told there and can be taken back', async () => {
        const managed = managedSessions(), { manage } = managed;
        manage.desk.did({ kind: 'archived', id: '9', title: 'Gone' });
        list(managed);
        expect(screen.getByText(/Archived Gone/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: copy.sessionUndo }));
        await waitFor(() => expect(screen.queryByText(/Archived Gone/)).toBeNull());
        expect(manage.unarchive).toHaveBeenCalledWith('9');
    });
});
