/** A World to write a file of and to arrange like one, for tests: the two sessions of `managedSessions`, the first one open with two objects in it, a kiosk and a town. */
import { vi } from 'vitest';
import { DESIGN_LAYOUT, type WorldLayout } from '@builderforce/creation-canvas-contract';
import type { TwinWorld } from '@builderforce/stage3d/models';
import type { RoomSurroundings } from '../../../roomDesigner/roomDesignerTypes';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { managedSessions } from '../../../viewSpec/sessions/managedSessions.test-util';
import { COPY, GROUND, object } from '../build/buildHand.test-util';
import { rowsAsLaid } from '../build/layoutRows';
import type { WorldArranger } from './arrangement';
import { rowsInWorld } from './rowsInWorld';
import type { WorldPaint } from './worldFigures';
import { worldRecord } from './worldRecord';

export const PLAN = 'object:plan', MAIL = 'object:mail', KIOSK = 'kiosk:canvas:insights';
const { one } = GROUND;

export const worldPlaces = (): AgentWorldRow[] => [
    { id: 'canvas:insights', title: 'Insights', landmark: 'insights' },
    object(PLAN, 'Launch plan', one.x - 3, one.z, {}, { landmark: 'card' }), object(MAIL, 'Mail', one.x + 3, one.z, {}, { landmark: 'card' }),
];

/** The World as a host gives it. `layout`: what people changed in it. */
export const worldHere = ({ layout, ...more }: Partial<Omit<RoomSurroundings, 'layout'>> & { layout?: Partial<WorldLayout> } = {}): RoomSurroundings => ({
    places: worldPlaces(), towns: [{ id: 'make', name: 'Make', hue: 'areaMake', places: [] }], sessions: managedSessions(),
    editing: { editable: true, carried: () => [] }, copy: COPY, layout: { ...DESIGN_LAYOUT, ...layout }, ...more,
});

/** What a file written of that World says. */
export const fileOf = (here: RoomSurroundings): TwinWorld => {
    const layout = here.layout ?? DESIGN_LAYOUT;
    return worldRecord({ rows: rowsAsLaid(rowsInWorld(here), layout), layout, sessions: here.sessions, privateIds: here.privateIds }).world;
};

const grey = <Tones extends object>(tokens: Tones) => Object.fromEntries(Object.keys(tokens).map((tone) => [tone, '#808080']));
export const GREY_PAINT: WorldPaint = { colors: grey(KG_TOKENS) as ThemeColors, world: grey(WORLD_TOKENS) as WorldColors };

export const arranger = (allowed = true) => ({ allowed, apply: vi.fn<WorldArranger['apply']>(async () => ({ done: true, left: [] })) });
