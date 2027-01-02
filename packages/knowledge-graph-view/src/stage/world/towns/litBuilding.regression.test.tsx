// @vitest-environment jsdom
/** regression: the building of the open place is lit on the ground while its panel is open, and only then. */
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { WorldColors } from '../../../scene/themeColors';
import { townPlaceRowId, townRows, type WorldTown } from '../../../viewSpec/worldTowns';
import { WorkspaceSiteContext } from '../hq/siteContext';
import type { WorldLayerProps } from '../worldLayers';
import { TownLayer } from './TownLayer';
import { townStands } from './townStands';

vi.mock('../landmarks/parts', async (original) => ({
    ...(await original<Record<string, unknown>>()),
    Part: ({ at, color }: { at: readonly number[]; color: string }) => <i data-testid="lit" data-at={at.join(',')} data-color={color} />,
}));
vi.mock('../solids/MergedSolids', () => ({ MergedSolids: () => null }));
vi.mock('../PlaceTarget', () => ({ PlaceTarget: () => null }));
vi.mock('./AppFace', () => ({ AppFace: () => null }));
vi.mock('../sessions/useGroundClicks', () => ({ useGroundClicks: () => undefined }));

const towns: readonly WorldTown[] = [{ id: 'make', name: 'Make', hue: 'areaMake', places: [{ id: 'team', name: 'Team', icon: 'person', open: vi.fn() }, { id: 'quality', name: 'Quality', icon: 'check', open: vi.fn() }] }];
const places = townRows(towns);
// Only the tone of the light is read here: what the town itself is built of is not drawn.
const props = { world: { worldFocus: 'focus-tone' } as unknown as WorldColors, shadows: false } as WorldLayerProps;
const ground = (openBuilding?: string) => (
    <WorkspaceSiteContext.Provider value={{ places, openPlace: vi.fn(), pickPlace: vi.fn(), ...(openBuilding && { openBuilding }) }}><TownLayer {...props} /></WorkspaceSiteContext.Provider>
);

it('regression: it lights under the open building, moves with it, and goes out on close', () => {
    const at = (id: string) => townStands(places)[0]!.buildings.find(({ row }) => row.id === townPlaceRowId(id))!;
    const lit = () => screen.getByTestId('lit').getAttribute('data-at')!.split(',').map(Number);
    const { rerender } = render(ground());
    expect(screen.queryByTestId('lit')).toBeNull();
    for (const id of ['quality', 'team']) {
        rerender(ground(townPlaceRowId(id)));
        expect([lit()[0], lit()[2]]).toEqual([at(id).x, at(id).z]);
        expect(screen.getByTestId('lit').getAttribute('data-color')).toBe('focus-tone');
    }
    rerender(ground());
    expect(screen.queryByTestId('lit')).toBeNull();
});

it('a place that stands in no town lights nothing', () => {
    render(ground(townPlaceRowId('integrations')));
    expect(screen.queryByTestId('lit')).toBeNull();
});
