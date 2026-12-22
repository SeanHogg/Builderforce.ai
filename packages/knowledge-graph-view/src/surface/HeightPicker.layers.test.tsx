// @vitest-environment jsdom
/** The Height choice to the mockup (`HEIGHTS`, M:2800-2806, 3521): Layers / Lines / Parts / Changes, a ▾ menu in the world HUD reading "Height: {current}". */
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { BUILDING_HEIGHTS, heightReadings, NATURAL_HEIGHTS } from '../compute/tasks/placement/buildingHeight';
import { surfaceFixture } from '../testing';
import { heightOf } from '../viewSpec/worldAliases';
import { WorldGraphContext, type WorldGraph } from '../viewSpec/worldGraph';
import { HeightPicker, heightTrigger, heightWords } from './HeightPicker';
import { BUILDING_HEIGHT_KEY, defaultBuildingHeight, getBuildingHeight, resetBuildingHeight, setBuildingHeight } from './useBuildingHeight';

afterEach(() => { window.localStorage.removeItem(BUILDING_HEIGHT_KEY); resetBuildingHeight(); });
const inWorld = (ui: ReactElement) => render(<WorldGraphContext.Provider value={{} as WorldGraph}>{ui}</WorldGraphContext.Provider>);

describe('the Height choices', () => {
    it('regression: are the mockup\'s four, Layers first, each with its words', () => {
        expect(BUILDING_HEIGHTS).toEqual(['layers', 'loc', 'parts', 'changes']);
        expect(BUILDING_HEIGHTS.map((id) => heightWords(L, id).label)).toEqual(['Layers', 'Lines', 'Parts', 'Changes']);
        expect(heightWords(L, 'layers').say).toBe(L.surface.scene.heightLayersSay);
        expect(heightOf('layers')).toBe('layers');
        expect(heightOf('lines')).toBe('loc');
    });

    it('regression: Layers reads each building\'s distinct layers, and stands in the world at its own storeys (unscaled)', () => {
        const g = surfaceFixture();
        const ref = (path: string) => `src:sys::${path}`;
        const kids = [
            { refs: [ref('web/main.tsx'), ref('web/page.tsx')] }, // entry + presentation
            { refs: [ref('api/routes.ts'), ref('api/useCase.ts')] }, // presentation + application
            { refs: [ref('db/repo.ts')] }, // infrastructure
            { refs: [] },
        ];
        expect(heightReadings(g, { below: () => [] }, kids, 'layers')).toEqual([2, 2, 1, 0]);
        expect([...NATURAL_HEIGHTS]).toEqual(['layers']);
    });

    it('regression: the trigger reads "Height: {current}"', () => {
        expect(heightTrigger(L, 'loc')).toBe('Height: Lines');
        expect(heightTrigger(L, 'layers')).toBe('Height: Layers');
    });

    it('offers Layers on the classic segment', () => {
        render(<HeightPicker labels={L} mode="map" flat={false} />);
        expect(screen.getByTestId('kg-height-layers').getAttribute('aria-label')).toBe('Layers');
    });

    it('regression: is a ▾ menu with the current value in its trigger in the world HUD', () => {
        setBuildingHeight('parts');
        inWorld(<HeightPicker labels={L} mode="map" flat={false} />);
        const menu = screen.getByTestId('kg-height-by');
        expect(menu.tagName).toBe('DETAILS');
        expect(menu.querySelector('summary')?.textContent).toContain('Height: Parts');
        expect(menu.querySelector('summary')?.getAttribute('aria-haspopup')).toBe('menu');
    });

    it('regression: opens on Layers in the world (the mockup\'s current), and on Lines on the classic report view', () => {
        expect(defaultBuildingHeight(true)).toBe('layers');
        expect(defaultBuildingHeight(false)).toBe('loc');
        inWorld(<HeightPicker labels={L} mode="map" flat={false} />);
        expect(screen.getByTestId('kg-height-by').querySelector('summary')?.textContent).toContain('Height: Layers');
        expect(getBuildingHeight(false)).toBe('loc');
    });

    it('regression: a viewer\'s choice wins over either host\'s default, and is remembered', () => {
        setBuildingHeight('changes');
        resetBuildingHeight();
        expect(getBuildingHeight(true)).toBe('changes');
        expect(getBuildingHeight(false)).toBe('changes');
    });

    it('draws nothing in Flat, as before', () => {
        const { container } = render(<HeightPicker labels={L} mode="map" flat />);
        expect(container.textContent).toBe('');
    });
});
