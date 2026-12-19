// @vitest-environment jsdom
/** The place plates of the HQ room, the board and the kiosks: one plate per place, named for its rows, busy when an agent is there. */
import { readdirSync, readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { busyPlaceIds, placeAnchors } from '../placeAnchors';
import { SignsOverlay } from './WorldSigns';

/** A camera that sees everything near: every point lands mid-stage. */
const projector: Projector = {
    width: 800, height: 600, pxPerWorld: 1, key: 'k',
    project(_x, _y, _z, out) { out[0] = 400; out[1] = 300; return true; },
};
const busAt = () => { const bus = new StageBus(); bus.frame(projector); return bus; };

// The HQ room (Chat, Room design), the board's pad (Board, Ideas, a card on it) and three kiosks: an app, the Terminal and
// a row no landmark names (a door kiosk).
const quarter: AgentWorldRow[] = [
    { id: 'canvas:chat', title: 'Chat', landmark: 'hq' },
    { id: 'canvas:room', title: 'Room design', landmark: 'hq' },
    { id: 'canvas:board', title: 'Board', landmark: 'board' },
    { id: 'canvas:ideas', title: 'Ideas', landmark: 'board' },
    { id: 'object:note', title: 'Launch checklist', landmark: 'card' },
    { id: 'object:app1', title: 'Phone line', landmark: 'app' },
    { id: 'canvas:terminal', title: 'Terminal', landmark: 'terminal' },
    { id: 'canvas:docs', title: 'Docs' },
];
const KIOSK_IDS = ['object:app1', 'canvas:terminal', 'canvas:docs'];

/** A file's code without its comments. */
const code = (url: URL): string => readFileSync(url, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

afterEach(cleanup);

describe('the HQ room, board and kiosk plates', () => {
    it('regression: the HQ room, the board and each kiosk get exactly one plate each, and no place draws a caption of its own', () => {
        const anchors = placeAnchors(quarter);
        render(<SignsOverlay bus={busAt()} places={quarter} anchors={anchors} copy={copy} agents={[]} openPlace={vi.fn()} />);
        for (const id of ['hq', 'board', ...KIOSK_IDS.map(row => `kiosk:${row}`)]) {
            const plates = document.querySelectorAll<HTMLElement>(`[data-place="${id}"]`);
            expect(plates, id).toHaveLength(1);
            expect(plates[0]!.hidden, id).toBe(false);
        }
        expect(document.querySelectorAll('.aw-place-plate')).toHaveLength(anchors.length);
        expect(document.querySelector('.aw-site-label')).toBeNull();
    });

    it('regression: a shared place\'s plate is named for all its rows and opens each through openPlace; a kiosk\'s opens its row', () => {
        const open = vi.fn();
        render(<SignsOverlay bus={busAt()} places={quarter} anchors={placeAnchors(quarter)} copy={copy} agents={[]} openPlace={open} />);
        const hq = document.querySelector<HTMLElement>('[data-place="hq"]')!;
        expect(hq.getAttribute('aria-label')).toBe('Chat · Room design');
        fireEvent.click(within(hq).getByRole('button', { name: 'Room design' }));
        expect(open).toHaveBeenLastCalledWith('canvas:room');
        const board = document.querySelector<HTMLElement>('[data-place="board"]')!;
        expect(board.getAttribute('aria-label')).toBe('Board · Ideas');
        fireEvent.click(within(board).getByRole('button', { name: 'Board' }));
        expect(open).toHaveBeenLastCalledWith('canvas:board');
        const terminal = document.querySelector<HTMLElement>('[data-place="kiosk:canvas:terminal"]')!;
        fireEvent.click(within(terminal).getByRole('button', { name: 'Terminal' }));
        expect(open).toHaveBeenLastCalledWith('canvas:terminal');
    });

    it('regression: a kiosk an agent is at says so on its plate, as a landmark\'s does', () => {
        const anchors = placeAnchors(quarter);
        // The busy set the layer reads from the ONE source (`useBusyPlaceIds` → `busyPlaceIds`), not from the lot signs' agents.
        const busy = busyPlaceIds(anchors, { agents: [{ id: 'b', role: 'Builder', focus: 'canvas:terminal' }], hiddenChats: new Set<string>() });
        expect([...busy]).toEqual(['kiosk:canvas:terminal']);
        render(<SignsOverlay bus={busAt()} places={quarter} anchors={anchors} busy={busy} copy={copy} agents={[]} />);
        expect(document.querySelector<HTMLElement>('[data-place="kiosk:canvas:terminal"]')!.hasAttribute('data-busy')).toBe(true);
        expect(document.querySelector<HTMLElement>('[data-place="hq"]')!.hasAttribute('data-busy')).toBe(false);
    });

    // A WebGL visual cannot be rendered here, so this one stays a coarse import check: no HQ, board or kiosk visual pulls in
    // drei's DOM overlay (`<Html>`) or the old caption class, so the plates above are the only labels these places get.
    it('regression: the HQ room, the board and the kiosk visuals import no DOM caption of their own (the plates are the one system)', () => {
        for (const dir of ['../hq/', '../board/', '../kiosk/']) {
            const url = new URL(dir, import.meta.url);
            for (const file of readdirSync(url).filter(name => name.endsWith('.tsx') && !name.includes('.test.'))) {
                const src = code(new URL(file, url));
                expect(src, dir + file).not.toMatch(/from '@react-three\/drei'/);
                expect(src, dir + file).not.toContain('aw-site-label');
            }
        }
    });
});
