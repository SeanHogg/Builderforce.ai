// @vitest-environment jsdom
/** The signs over the World, to the systems mockup: a town's with its icon and count, a session's with the arrow in, and none over another. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { baseDeclarations } from '../../../testCss';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import { townRows } from '../../../viewSpec/worldTowns';
import { WorldNavRail } from '../../../viewSpec/WorldNavRail';
import { StageBus } from '../../anchor/stageBus';
import { setWorldPointed } from '../../interaction/worldPointed';
import { placeAnchors } from '../placeAnchors';
import { placedSignsOf, setPlacedSigns } from './placedSigns';
import { PlacePlate, signWords } from './PlacePlate';
import { SignsOverlay } from './WorldSigns';

const read = (file: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), file), 'utf8');
afterEach(cleanup);

const rows = townRows([
    { id: 'make', name: 'Make', hue: 'areaMake', icon: 'tools', needs: 3, places: [{ id: 'apps', name: 'Apps', icon: 'apps', open: vi.fn() }] },
    { id: 'account', name: 'Account', hue: 'account', icon: 'person', places: [{ id: 'plan', name: 'Plan', icon: 'card', open: vi.fn() }] },
]);
const row = (id: string) => rows.find((each) => each.id === id)!;

it('a town\'s sign says it is a town, My account says so, and everything else its name', () => {
    expect(signWords(row('town:make'), copy)).toBe('Make Town');
    expect(signWords(row('town:account'), copy)).toBe('My account');
    expect(signWords(row('town-place:apps'), copy)).toBe('Apps');
    expect(signWords({ title: 'Insights' }, copy)).toBe('Insights');
});

it('regression: a town\'s sign has its icon, its name and the count that needs the person; a building\'s has no icon', () => {
    const anchors = placeAnchors(rows);
    const plate = (id: string) => render(<PlacePlate anchor={anchors.find((anchor) => anchor.rows[0]?.id === id)!} busy={false} copy={copy} onOpen={vi.fn()} />).container;
    const town = plate('town:make');
    expect(town.querySelector('.aw-place-plate__icon')).toBeTruthy();
    expect(within(town).getByText('Make Town')).toBeTruthy();
    expect(town.querySelector('.aw-place-plate__needs')!.textContent).toBe('3');
    expect(plate('town-place:apps').querySelector('.aw-place-plate__icon')).toBeNull();
});

it('regression: the signs are the dark plates, with a pointer, and their count wears the one "needs you" colour', () => {
    const css = read('../worldOverlays.css'), sessions = read('../sessions/sessionPlates.css');
    for (const body of [baseDeclarations(css, '.aw-place-plate__row'), baseDeclarations(css, '.aw-plate'), baseDeclarations(sessions, '.aw-session-plate')]) {
        expect(body).toContain('background:var(--stage-sign,');
        expect(body).toContain('color:var(--stage-sign-text,');
    }
    expect(baseDeclarations(css, '.aw-place-plate::after')).toContain('clip-path:polygon(');
    for (const body of [baseDeclarations(css, '.aw-place-plate__needs'), baseDeclarations(sessions, '.aw-session-plate > em')]) expect(body).toContain('background:var(--needs-you,');
});

it('regression: a far badge is out of sight until it is pointed at, focused or picked, or Build is on', () => {
    const css = read('../../interaction/interaction.css');
    expect(baseDeclarations(css, ".aw-handle[data-m='dot']:not(:hover, :focus-visible, [aria-pressed='true']) > i")).toBe('opacity:0;');
    expect(baseDeclarations(css, ".aw-stage[data-build] .aw-handle[data-m='dot'] > i")).toBe('opacity:1;');
});

it('regression: a far place is named, by its own sign, while the pointer or the keyboard is on it or on that sign', () => {
    // Far over the World: a town is named there, a place in it is not.
    const projector: Projector = { width: 800, height: 600, pxPerWorld: 0.01, key: 'k', project(_x, _y, _z, out) { out[0] = 400; out[1] = 300; return true; } };
    const bus = new StageBus(), again = vi.fn();
    bus.frame(projector);
    bus.invalidate = again;
    render(<SignsOverlay bus={bus} places={rows} copy={copy} agents={[]} openPlace={vi.fn()} />);
    const sign = document.querySelector<HTMLElement>('[data-place="town-place:apps"]')!;
    const other = document.querySelector<HTMLElement>('[data-place="town-place:plan"]')!;
    const shownWith = (key: string | null) => { again.mockClear(); setWorldPointed(bus, key); bus.frame(projector); return [!sign.hidden, !other.hidden]; };
    expect(shownWith(null)).toEqual([false, false]);
    expect(shownWith('town-place:apps')).toEqual([true, false]);
    expect(again, 'the frame that shows it').toHaveBeenCalled();
    within(sign).getByRole('button').focus();
    expect(shownWith(null)).toEqual([true, false]);
    within(sign).getByRole('button').blur();
    expect(again).toHaveBeenCalled();
    expect(shownWith(null)).toEqual([false, false]);
});

it('regression: the signs say where they stand, so the sessions\' keep off them, and take it back when they go', () => {
    const projector: Projector = { width: 800, height: 600, pxPerWorld: 1, key: 'k', project(_x, _y, _z, out) { out[0] = 400; out[1] = 300; return true; } };
    const bus = new StageBus();
    bus.frame(projector);
    const view = render(<SignsOverlay bus={bus} places={[{ id: 'canvas:launch', title: 'Launch', landmark: 'launch' }]} copy={copy} agents={[]} />);
    expect(placedSignsOf(bus).some(({ x }) => x === 400)).toBe(true);
    view.unmount();
    expect(placedSignsOf(bus)).toHaveLength(0);
});

it('another frame is asked for only when a sign came, went or moved', () => {
    const bus = new StageBus(), at = { x: 10, y: 10, h: 5, half: 5 };
    expect(setPlacedSigns(bus, [at])).toBe(true);
    expect(setPlacedSigns(bus, [{ ...at }])).toBe(false);
    expect(setPlacedSigns(bus, [{ ...at, x: 40 }])).toBe(true);
});

it('regression: Flat and ? are words in the control column, and ? keeps its full name', () => {
    render(<WorldNavRail copy={copy} rig={null} flat={false} onFlat={vi.fn()} onHelp={vi.fn()} />);
    const control = (id: string) => screen.getByTestId('agent-world-zoomrail').querySelector<HTMLElement>(`[data-nav="${id}"]`)!;
    expect([control('flat').textContent, control('help').textContent]).toEqual([copy.navFlat, '?']);
    expect(control('help').getAttribute('aria-label')).toBe(copy.navHelp);
    for (const id of ['flat', 'help']) expect(control(id).querySelector('svg')).toBeNull();
});
