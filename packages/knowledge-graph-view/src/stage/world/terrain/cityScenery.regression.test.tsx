// @vitest-environment jsdom
/** regression: without a project the design's city stands round the HQ as scenery, and it leaves the ground to everything that is the person's own. */
import type { ReactNode } from 'react';
import { cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../../scene/themeColors';
import type { AgentWorldRow, SiteSignState } from '../../../viewSpec/agentWorldTypes';
import { ConstructionSiteContext } from '../construction/constructionSite';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import { LANDMARK_SITES } from '../landmarks/landmarkSites';
import { cityBlocks, yardLandmarks } from './cityBlocks';
import { clearGround } from './sceneryLayout';
import { useScenery } from './useSceneryGround';

const drawn = vi.hoisted(() => new Set<string>());
const named = vi.hoisted(() => (props: { name: string }) => { drawn.add(props.name); return null; });
vi.mock('../solids/InstancedSolids', () => ({ InstancedSolids: named }));
vi.mock('../solids/MergedSolids', () => ({ MergedSolids: named }));
vi.mock('../landmarks/FigureParts', () => ({ FigureParts: () => null }));

const { CityScenery } = await import('./CityScenery');

const HQ = { x: 0, z: 0 };
const on = ({ x, z }: { x: number; z: number }, size = 4) => ({ x: x - size / 2, y: z - size / 2, w: size, h: size });
const walls = (...asked: Parameters<typeof cityBlocks>) => cityBlocks(...asked).filter(({ tone }) => tone === 'envelope');

describe('the city\'s blocks', () => {
    it('regression: they stand in the design\'s four districts, on free ground, each with a road to the plaza', () => {
        const all = cityBlocks(HQ, [], clearGround([], {})), districts = all.filter(({ tone }) => tone === 'district');
        expect(districts.map(({ x, z }) => [x, z])).toEqual([[-25, -8], [25, -8], [-25, 15], [25, 15]]);
        expect(all.filter(({ tone }) => tone === 'road')).toHaveLength(4);
        for (const { x, z, w, d } of walls(HQ, [], [])) {
            const under = districts.find((district) => Math.abs(x - district.x) + w / 2 <= district.w / 2 && Math.abs(z - district.z) + d / 2 <= district.d / 2);
            expect(under).toBeDefined();
        }
    });

    it('regression: a session\'s ground keeps its district and the roads over it away, and leaves the others', () => {
        const taken = [on({ x: -25, z: -8 })], left = walls(HQ, taken, taken);
        expect(left.some(({ x, z }) => x < 0 && z < 0)).toBe(false);
        expect(left.some(({ x }) => x > 0)).toBe(true);
        const onRoad = [on({ x: -18.5, z: 11.1 }, 2)];
        expect(cityBlocks(HQ, onRoad, []).filter(({ tone }) => tone === 'road')).toHaveLength(3);
    });
});

it('regression: a landmark of the yards stands at its own site, and not where the person\'s own place or a session stands', () => {
    const kinds = (...asked: Parameters<typeof yardLandmarks>) => yardLandmarks(...asked).map(({ kind }) => kind);
    const clear = clearGround([], {});
    expect(kinds(new Set(), clear)).toEqual(['data', 'workshop', 'depot', 'testlab', 'gateway', 'launch']);
    for (const { kind, at: [x, , z] } of yardLandmarks(new Set(), clear)) expect([x, z]).toEqual([...LANDMARK_SITES[kind].home]);
    expect(kinds(new Set(['launch', 'site']), clear)).not.toContain('launch');
    const [x, z] = LANDMARK_SITES.data.home;
    expect(kinds(new Set(), [...clear, on({ x, z })])).not.toContain('data');
});

it('regression: no tree and no tuft stands in a yard\'s landmark, and with a project they stand there again', () => {
    const [x, z] = LANDMARK_SITES.workshop.home;
    const places: readonly AgentWorldRow[] = [];
    const inYard = (status: SiteSignState['status']) => {
        const wrapper = ({ children }: { children: ReactNode }) => <ConstructionSiteContext.Provider value={{ status }}>
            <WorkspaceSiteContext.Provider value={{ places } as unknown as WorkspaceSiteValue}>{children}</WorkspaceSiteContext.Provider>
        </ConstructionSiteContext.Provider>;
        const { result } = renderHook(() => useScenery('full'), { wrapper });
        return result.current.filter((solid) => Math.abs(solid.x - x) < 2.6 && Math.abs(solid.z - z) < 2.6);
    };
    expect(inYard('ready').length).toBeGreaterThan(0);
    expect(inYard('idle')).toEqual([]);
});

describe('when it is drawn', () => {
    const colors = Object.fromEntries(Object.keys(KG_TOKENS).map((tone) => [tone, tone])) as ThemeColors;
    const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, tone])) as WorldColors;
    const draw = (status: SiteSignState['status'], places: readonly AgentWorldRow[] = []) => {
        drawn.clear();
        render(<ConstructionSiteContext.Provider value={{ status }}><WorkspaceSiteContext.Provider value={{ places } as unknown as WorkspaceSiteValue}>
            <CityScenery colors={colors} world={world} />
        </WorkspaceSiteContext.Provider></ConstructionSiteContext.Provider>);
        return [...drawn];
    };
    afterEach(cleanup);

    it('regression: only without a project, never beside a project\'s own code nor while it is read', () => {
        expect(draw('idle')).toContain('city-scenery-blocks');
        for (const status of ['loading', 'ready', 'empty', 'error'] as const) expect(draw(status)).toEqual([]);
    });

    it('regression: the person\'s own launch pad stands there once, as their place', () => {
        expect(draw('idle')).toContain('city-scenery-launch');
        expect(draw('idle', [{ id: 'mine', title: 'Site', landmark: 'launch' }])).not.toContain('city-scenery-launch');
    });
});
