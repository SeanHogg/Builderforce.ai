// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { laySessions } from '../../stage/world/sessions/sessionGround';
import { AGENT_WORLD_COPY_EN as copy } from '../agentWorldCopy';
import { AgentWorldSurface } from '../AgentWorldSurface';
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
});
