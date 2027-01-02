// @vitest-environment jsdom
/** regression: an entered session is never bare: what the list tells of it stands there until its board's own objects do, and never beside them. */
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { WORLD_TOKENS, type WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { WorldSessionEntry, WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import type { ObjectModelsProps } from '../field/objects/ObjectModels';
import { WorkspaceSiteContext } from '../hq/siteContext';
import type { WorldLayerProps } from '../worldLayers';

const drawn = vi.hoisted(() => ({ props: null as unknown }));
vi.mock('../field/objects/ObjectModels', () => ({ ObjectModels: (props: unknown) => { drawn.props = props; return null; } }));
vi.mock('@react-three/fiber', async (original) => {
    const state = { gl: { domElement: document.createElement('canvas') }, invalidate: () => undefined };
    return { ...(await original<Record<string, unknown>>()), useThree: (pick?: (now: unknown) => unknown) => (pick ? pick(state) : state) };
});
vi.mock('@react-three/drei', () => ({ Html: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

const { SessionAreas } = await import('./SessionAreas');

const bus = { projector: null, invalidate: () => undefined, pick: () => null, onFrame: () => () => undefined } as unknown as StageBus;
const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, '#123456'])) as WorldColors;
const session = (id: string, x: number, marks: NonNullable<WorldSessionEntry['marks']>): WorldSessionEntry => ({
    id, title: id, stand: { on: 'ground', auto: true, area: { x, y: 20, w: 14, h: 10, hue: 20 } }, objectCount: 1, needsYou: 0, running: false, canEdit: true, marks,
});
const LIST = [session('a', 40, [['note', 0, 0, 200, 150]]), session('b', 70, [['note', 0, 0, 200, 150]])];
const OWN: AgentWorldRow = { id: 'canvas:n1', title: 'Mine', landmark: 'card', object: { x: 45, z: 24, width: 3, depth: 3, kind: 'note' } };

function marksWith(entered: string | null, places: readonly AgentWorldRow[], list: readonly WorldSessionEntry[] = LIST): string[] {
    const sessions: WorldSessions = { list, entered, taken: [], enter: vi.fn(), setArea: vi.fn() };
    render(<StageBusContext.Provider value={bus}>
        <WorkspaceSiteContext.Provider value={{ places, openPlace: vi.fn(), pickPlace: vi.fn(), sessions }}><SessionAreas {...{ world, shadows: true } as WorldLayerProps} /></WorkspaceSiteContext.Provider>
    </StageBusContext.Provider>);
    return (drawn.props as ObjectModelsProps).objects.map(({ row }) => row.id);
}
afterEach(cleanup);

it('regression: the entered session keeps what the list tells of it until its board\'s objects stand, and has them once', () => {
    expect(marksWith(null, [])).toEqual(['a:0', 'b:0']);
    expect(marksWith('a', [{ id: 'hq', title: 'HQ', landmark: 'hq' }])).toEqual(['a:0', 'b:0']);
    expect(marksWith('a', [OWN])).toEqual(['b:0']);
});

it('regression: a board that is known to be empty has nothing standing in its session', () => {
    expect(marksWith('a', [], [{ ...LIST[0]!, marks: [] }, LIST[1]!])).toEqual(['b:0']);
});

it('regression: what stands in the sessions is the background: no shadow, no glow, nothing to point at', () => {
    marksWith('a', [OWN]);
    expect(drawn.props).toMatchObject({ shadows: false, plain: true, pointable: false });
});
