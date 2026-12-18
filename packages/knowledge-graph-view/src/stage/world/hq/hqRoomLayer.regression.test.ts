import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import { describe, expect, it, vi } from 'vitest';
import { WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { readHandleTag } from '../../interaction/affordances';
import { boardBands } from '../board/boardLayout';
import type { sharedPlaceHandle } from '../placeHandle';
import { classifyPlaces } from '../placeRegistry';
import type { WorkspaceSiteValue } from './siteContext';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HqRoom, type HqRoomProps } from './HqRoom';
import { usePlaceLayer } from '../usePlaceLayer';
import { HqRoomLayer, hqRoomWiring } from './HqRoomLayer';

vi.mock('./HqRoom', () => ({ HqRoom: vi.fn((_props: HqRoomProps) => null) }));
vi.mock('../usePlaceLayer', () => ({ usePlaceLayer: vi.fn() }));
vi.mock('@builderforce/stage3d', async (original) => ({
    ...await original<typeof import('@builderforce/stage3d')>(), useRoomPalette: () => ({}),
}));

const WORLD = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, `tone:${tone}`])) as WorldColors;
const COLORS = { accent: 'accent' } as ThemeColors;

const PLACES: AgentWorldRow[] = [
    { id: 'canvas:chat', title: 'Chat', landmark: 'hq' },
    { id: 'canvas:room', title: 'Room design', landmark: 'hq' },
    { id: 'object:note', title: 'Launch checklist', landmark: 'card' },
    { id: 'object:plan', title: 'Plan', landmark: 'card' },
];

function site(places: AgentWorldRow[]): WorkspaceSiteValue {
    return { places, openPlace: vi.fn(), pickPlace: vi.fn(), placeAction: vi.fn(), run: { 'canvas:room': 'running' } };
}

describe('the HQ room layer wiring', () => {
    it('regression: the HQ shell group carries the shared place handle of the HQ rows', () => {
        const s = site(PLACES);
        const wiring = hqRoomWiring({ site: s, places: classifyPlaces(PLACES) }, COLORS, WORLD);
        const tag = readHandleTag(wiring.handle!)!;
        expect(tag.key).toBe('canvas:chat');
        expect(tag.alsoOpens).toEqual([{ id: 'canvas:room', name: 'Room design' }]);
        expect(tag.running).toBe(true);
        tag.actions?.run?.();
        expect(s.placeAction).toHaveBeenCalledWith('canvas:chat', 'run');
    });

    it('stands untagged without an HQ row, and lays one diorama band per board card', () => {
        const cards = PLACES.filter((row) => row.landmark === 'card');
        const wiring = hqRoomWiring({ site: site(cards), places: classifyPlaces(cards) }, COLORS, WORLD);
        expect(wiring.handle).toBeNull();
        expect(wiring.bands).toEqual(boardBands(2, COLORS, WORLD));
        expect(hqRoomWiring({ site: site([]), places: classifyPlaces([]) }, COLORS, null)).toMatchObject({ bands: [], theme: 'dark' });
    });

    it('regression: the layer tags the room shell and supplies the card bands to the table top', () => {
        const state = site(PLACES);
        vi.mocked(usePlaceLayer).mockReturnValue({ site: state, places: classifyPlaces(PLACES), copy: AGENT_WORLD_COPY_EN, agents: [] });
        renderToStaticMarkup(createElement(HqRoomLayer, { colors: COLORS, world: WORLD, crowd: null, reducedMotion: true, shadows: false }));
        const props = vi.mocked(HqRoom).mock.calls.at(-1)![0];
        const shell = props.wrapShell!('shell') as ReactElement<{ userData: ReturnType<typeof sharedPlaceHandle> }>;
        const handle = readHandleTag(shell.props.userData)!;
        expect(handle.key).toBe('canvas:chat');
        handle.actions?.publish?.();
        expect(state.placeAction).toHaveBeenCalledWith('canvas:chat', 'publish');
        expect((props.tableTop as ReactElement<{ bands: string[] }>).props.bands).toEqual(boardBands(2, COLORS, WORLD));
    });
});
