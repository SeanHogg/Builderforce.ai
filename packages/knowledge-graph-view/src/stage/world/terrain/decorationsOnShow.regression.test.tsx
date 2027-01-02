// @vitest-environment jsdom
/** regression: looking straight down hides the island's scenery, and with it went what people put down, while Build still took more of it. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DESIGN_LAYOUT, type WorldLayout } from '@builderforce/creation-canvas-contract';
import { WORLD_TOKENS, type WorldColors } from '../../../scene/themeColors';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import type { SolidsProps } from '../solids/InstancedSolids';
import { groupSolids } from '../solids/solidModel';
import type { WorldLayerProps } from '../worldLayers';

const drawn = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../solids/InstancedSolids', () => ({ InstancedSolids: (props: { name: string }) => { drawn.set(props.name, props); return <i data-testid={props.name} />; } }));
vi.mock('../construction/dashed', async (original) => ({ ...await original<typeof import('../construction/dashed')>(), useLineSet: () => null }));

const { TerrainLayer } = await import('./TerrainLayer');

const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, '#336699'])) as WorldColors;
const lamps = (many: number): WorldLayout => ({ ...DESIGN_LAYOUT, decor: Object.fromEntries(Array.from({ length: many }, (_, i) => [`d-${i}`, { kind: 'lamp' as const, x: i * 2, z: 20 }])) });
const meshes = () => groupSolids((drawn.get('world-decorations') as SolidsProps<string>).solids).length;

/** The stage as it is seen from straight above. */
function fromAbove() {
    const invalidate = vi.fn(), bus = { extrudeScale: () => 0, invalidate, onFrame: () => () => undefined } as unknown as StageBus;
    const view = (layout: WorldLayout, tool: object | null) => <StageBusContext.Provider value={bus}>
        <WorkspaceSiteContext.Provider value={{ places: [], build: { layout, canLayout: true, tool } } as unknown as WorkspaceSiteValue}>
            <TerrainLayer {...{ world, colors: {}, crowd: null, reducedMotion: true } as unknown as WorldLayerProps} />
        </WorkspaceSiteContext.Provider>
    </StageBusContext.Provider>;
    const { rerender, getByTestId } = render(view(lamps(1), null));
    /** With no WebGL root a group is an unknown tag that is told whether it is on show. */
    const onShow = (name: string) => {
        for (let at = getByTestId(name).parentElement; at; at = at.parentElement) if ((at as { visible?: boolean }).visible === false) return false;
        return true;
    };
    return { invalidate, onShow, again: (layout: WorldLayout, tool: object | null) => rerender(view(layout, tool)) };
}
afterEach(() => { cleanup(); drawn.clear(); });

it('regression: what people put down is drawn from above as well, in one mesh for each shape of it', () => {
    const { onShow, again } = fromAbove();
    expect([onShow('world-scenery'), onShow('world-decorations')]).toEqual([false, true]);
    const ofOne = meshes();
    expect(ofOne).toBeGreaterThan(0);
    again(lamps(40), null);
    expect(meshes()).toBe(ofOne);
});

it('regression: the island\'s own scenery is on show from above for as long as Build is on', () => {
    const { onShow, again, invalidate } = fromAbove(), layout = lamps(1);
    invalidate.mockClear();
    again(layout, {});
    expect(onShow('world-scenery')).toBe(true);
    expect(invalidate).toHaveBeenCalled();
    again(layout, null);
    expect(onShow('world-scenery')).toBe(false);
});
