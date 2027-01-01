// @vitest-environment jsdom
/** Inside the HQ's building: the path a person took into a piece, the way out of it one Esc at a time, and the elevator between its levels. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { building } from '../roomDesigner/buildingFixture';
import { useRoomView, type RoomView } from '../roomDesigner/roomView';
import { baseDeclarations } from '../testCss';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { AgentWorldSurface } from './AgentWorldSurface';
import { useRoomInside } from './useRoomInside';
import { afterStageEscape, useWorldKeys, type WorldKeySteps } from './useWorldKeys';

afterEach(() => { sessionStorage.clear(); });

/** The World around a room, with what its stage would do to the view at hand. */
function openWorld(design: CanvasRoomDesign = building()) {
    const now = {} as { view: RoomView };
    function Host() {
        now.view = useRoomView(design);
        return <AgentWorldSurface site={{ status: 'ready' }} stage={<p>stage</p>} room={{ design, view: now.view, pieceName: ({ id }) => id }} />;
    }
    render(<Host />);
    return { now, enter: (id: string) => act(() => now.view.enter(id)) };
}
/** The path on screen, without the home it starts at; empty when none is shown. */
const path = () => {
    const nav = screen.queryByTestId('agent-world-crumbs');
    return nav ? [...nav.querySelectorAll('button, [aria-current]')].slice(1).map((crumb) => crumb.textContent) : [];
};
const esc = (from: Element = document.body) => fireEvent.keyDown(from, { key: 'Escape' });
const elevator = () => within(screen.getByTestId('agent-world-room-elevator'));
const pressed = () => elevator().getAllByRole('button').filter((button) => button.getAttribute('aria-pressed') === 'true').map((button) => button.textContent);

describe('the way into a piece and out of it', () => {
    it('shows every piece a person is inside of, and Esc steps out of one at a time', () => {
        const { enter } = openWorld();
        expect(path()).toEqual([]);
        enter('plant');
        expect(path()).toEqual(['desk', 'lamp', 'plant']);
        esc();
        expect(path()).toEqual(['desk', 'lamp']);
        esc();
        expect(path()).toEqual(['desk']);
        esc();
        expect(path()).toEqual([]);
    });

    it('a crumb goes straight to its piece, and home out of all of them', () => {
        const { now, enter } = openWorld();
        enter('plant');
        fireEvent.click(screen.getByRole('button', { name: 'desk' }));
        expect(now.view.inside).toBe('desk');
        enter('plant');
        fireEvent.click(within(screen.getByTestId('agent-world-crumbs')).getByRole('button', { name: copy.home }));
        expect(now.view.inside).toBeNull();
    });

    it('Esc from inside the panel leaves the piece first, and closes the panel only then', () => {
        const { enter } = openWorld();
        enter('desk');
        const tab = screen.getByTestId('agent-world-tab-needsYou');
        tab.focus();
        esc(tab);
        expect(path()).toEqual([]);
        expect(screen.getByTestId('agent-world-drawer').getAttribute('data-open')).toBe('true');
        esc(screen.getByTestId('agent-world-tab-needsYou'));
        expect(screen.getByTestId('agent-world-drawer').getAttribute('data-open')).toBe('false');
    });
});

describe('the leavePiece step among the others', () => {
    it('comes after the stage let go of its pick, and before the chat focus', () => {
        const calls: string[] = [];
        const state = { picked: true, pieces: 2, focus: true };
        const onStage = (event: KeyboardEvent) => {
            if (event.defaultPrevented || !state.picked) return;
            state.picked = false;
            calls.push('pick');
            event.preventDefault();
        };
        // Registered first, as a stage's own listener in the same dispatch.
        window.addEventListener('keydown', onStage);
        const steps = (): WorldKeySteps => ({
            find: () => null, coachOpen: false, closeCoach: vi.fn(), fullView: false, closeFull: vi.fn(), drawerOpen: false, closeDrawer: vi.fn(),
            walking: () => false, stopWalking: vi.fn(), toggleDrawer: vi.fn(), showSelected: vi.fn(),
            leavePiece: state.pieces ? () => { state.pieces -= 1; calls.push('piece'); } : undefined,
            focus: state.focus ? { clear: () => { state.focus = false; calls.push('focus'); } } : null,
        });
        const { rerender } = renderHook(() => useWorldKeys(true, steps()));
        try {
            for (let key = 0; key < 5; key++) { esc(); rerender(); }
        } finally { window.removeEventListener('keydown', onStage); }
        expect(calls).toEqual(['pick', 'piece', 'piece', 'focus']);
    });

    it('leaves the blueprint and the view alone while there is a piece to leave', () => {
        const steps = { leavePiece: vi.fn(), focus: null, closeDiagram: vi.fn(), leaveView: vi.fn() };
        expect(afterStageEscape(steps)).toBe(true);
        expect(steps.leavePiece).toHaveBeenCalledTimes(1);
        expect(steps.closeDiagram).not.toHaveBeenCalled();
        expect(steps.leaveView).not.toHaveBeenCalled();
    });
});

describe('the elevator', () => {
    it('lists the storeys from the top down, the ground as the first floor and the cellar under it', () => {
        openWorld();
        expect(elevator().getAllByRole('button').map((button) => button.textContent)).toEqual(['Floor 2 · Upstairs', `Floor 1 · ${copy.roomGround}`, 'Floor -1 · Cellar']);
        expect(pressed()).toEqual([]);
    });

    it('regression: it stands in the top bar\'s own rows after Look / Walk / Design, so it can never lie on them', () => {
        openWorld();
        const panel = screen.getByTestId('agent-world-room-elevator'), modes = screen.getByTestId('agent-world-modes');
        expect(panel.parentElement).toBe(screen.getByTestId('agent-world-topbar'));
        expect(modes.parentElement).toBe(panel.parentElement);
        expect(modes.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'worldHud.css'), 'utf8');
        expect(baseDeclarations(css, '.aw-topbar')).toContain('flex-wrap:wrap');
        expect(baseDeclarations(css, '.aw-elevator')).toContain('margin-inline-start:auto');
        expect(baseDeclarations(css, '.aw-elevator')).not.toMatch(/position:|top:|(?:^|;)right:/);
    });

    it('shows the floor that is pressed, and the whole building again', () => {
        const { now } = openWorld();
        fireEvent.click(elevator().getByRole('button', { name: 'Floor 2 · Upstairs' }));
        expect(now.view.level).toBe('upstairs');
        expect(pressed()).toEqual(['Floor 2 · Upstairs']);
        fireEvent.click(elevator().getByRole('button', { name: `Floor 1 · ${copy.roomGround}` }));
        expect(now.view.level).toBeNull();
        expect(pressed()).toEqual([`Floor 1 · ${copy.roomGround}`]);
        fireEvent.click(elevator().getByRole('button', { name: copy.roomWhole }));
        expect(now.view.level).toBeUndefined();
        expect(elevator().queryByRole('button', { name: copy.roomWhole })).toBeNull();
    });

    it('takes a person out of the piece they are inside of', () => {
        const { enter } = openWorld();
        enter('desk');
        fireEvent.click(elevator().getByRole('button', { name: 'Floor -1 · Cellar' }));
        expect(path()).toEqual([]);
    });

    it('is not there for a room with one storey', () => {
        openWorld(building({ levels: [] }));
        expect(screen.queryByTestId('agent-world-room-elevator')).toBeNull();
    });
});

it.each([
    ['in another view', { outer: null, away: true }],
    ['inside a building of the code', { outer: { crumbs: [{ depth: 0, name: 'home' }, { depth: 1, name: 'src' }], climb: vi.fn(), diagram: null, showDiagram: () => false, code: false }, away: false }],
])('away from the city, %s, the HQ adds no path, no step out and no elevator', (_where, where) => {
    const design = building();
    const view: RoomView = { level: undefined, inside: 'desk', showLevel: vi.fn(), enter: vi.fn() };
    const { result } = renderHook(() => useRoomInside({ room: { design, view }, copy, labels: undefined, ...where }));
    expect(result.current).toEqual({ scene: where.outer, leave: undefined, elevator: undefined });
});
