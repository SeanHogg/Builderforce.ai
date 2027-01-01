// @vitest-environment jsdom
/** What a narrow window used to hide with nowhere else to find it: the floors, the replay speed and the workforce's budget. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { building } from '../roomDesigner/buildingFixture';
import { useRoomView, type RoomView } from '../roomDesigner/roomView';
import { baseDeclarations, cssRules, mediaDeclarations } from '../testCss';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { AgentWorldSurface } from './AgentWorldSurface';
import { WorldTimeline } from './WorldTimeline';
import { NARROW_VIEWS_QUERY } from './WorldViewsMenu';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(join(here, file), 'utf8');
const SURFACE = read('agentWorldSurface.css');
const HUD = read('worldHud.css');

beforeEach(() => { vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === NARROW_VIEWS_QUERY, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })); });
afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });

describe('the elevator on a phone', () => {
    it('regression: the room\'s levels are a list to choose from, with the way back to the whole building in it', () => {
        const now = {} as { view: RoomView }, design = building();
        function Host() {
            now.view = useRoomView(design);
            return <AgentWorldSurface site={{ status: 'ready' }} stage={<p>stage</p>} room={{ design, view: now.view, pieceName: ({ id }) => id }} />;
        }
        render(<Host />);
        const list = () => within(screen.getByTestId('agent-world-room-elevator')).getByRole('combobox') as HTMLSelectElement;
        const choose = (name: string) => fireEvent.change(list(), { target: { value: (within(list()).getByRole('option', { name }) as HTMLOptionElement).value } });
        expect(within(list()).queryByRole('option', { name: copy.roomWhole })).toBeNull();
        choose('Floor 2 · Upstairs');
        expect(now.view.level).toBe('upstairs');
        expect(list().selectedOptions[0]!.textContent).toBe('Floor 2 · Upstairs');
        choose(`Floor 1 · ${copy.roomGround}`);
        expect(now.view.level).toBeNull();
        choose(copy.roomWhole);
        expect(now.view.level).toBeUndefined();
    });

    it('regression: no width hides it, and it is a finger high', () => {
        const hides = [...cssRules(SURFACE), ...cssRules(HUD)].filter((rule) => rule.within.length && rule.body.includes('display:none')).flatMap((rule) => rule.selectors);
        for (const gone of ['.aw-elevator', '[data-speed]']) expect(hides.filter((selector) => selector.includes(gone)), gone).toEqual([]);
        expect(baseDeclarations(HUD, '.aw-elevator > select')).toContain('min-height:44px');
    });
});

describe('the timeline on a narrow window', () => {
    it('regression: the speed has its button, and the budget is in the replay list where the row has no place for it', () => {
        render(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} activity={[]} budget={{ spent: 1.5, cap: 5, period: 'day' }} />);
        expect(document.querySelector('.aw-timeline [data-speed]')).not.toBeNull();
        fireEvent.click(screen.getByRole('button', { name: copy.replaySource }));
        const list = screen.getByTestId('agent-world-budget-list');
        expect(list.closest('.aw-srcpop')!.hasAttribute('hidden')).toBe(false);
        expect(list.textContent).toBe(screen.getByTestId('agent-world-budget').textContent);
        const narrow = '@media (max-width:1700px)';
        expect(mediaDeclarations(SURFACE, narrow, '.aw-timeline > .aw-budget')).toContain('display:none');
        expect(mediaDeclarations(SURFACE, narrow, '.aw-srcpop .aw-budget')).toContain('display:flex');
        expect(baseDeclarations(SURFACE, '.aw-srcpop .aw-budget')).toContain('display:none');
    });

    it('regression: at 360 px the rows still fit: with the speed shown the lanes give way, and the search opens inside the screen', () => {
        const phone = '@media (max-width:760px)';
        // Play and speed (2 x 44 px) and the source (34vw and 44 px) leave the lanes the rest of the timeline's row.
        expect(mediaDeclarations(SURFACE, phone, '.aw-timeline')).toContain('grid-template-columns:auto auto minmax(0,1fr)');
        expect(mediaDeclarations(read('worldTimeline.css'), phone, '.aw-srcbtn')).toContain('max-width:34vw');
        expect(baseDeclarations(read('worldHeader.css'), '.aw-viewtools .aw-header__search--pop.aw-field')).toContain('width:min(18rem, calc(100vw - 96px))');
        expect(baseDeclarations(SURFACE, '.aw-header')).toContain('min-width:0');
    });
});
