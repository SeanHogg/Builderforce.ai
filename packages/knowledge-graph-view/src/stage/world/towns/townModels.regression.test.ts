// @vitest-environment jsdom
/** regression: every place a person has stands in its town as a model of its own, and a lot nothing stands on is a garden. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { townRows, type TownId, type WorldTown } from '../../../viewSpec/worldTowns';
import { WORLD_TOKENS } from '../../../scene/themeTokens';
import { TOWN_LOT, TOWN_SITES, townLots } from '../terrain/townSites';
import { iconPicture } from './AppFace';
import { APP_MODEL, buildingHeight, buildingParts, modelOf } from './townBuildings';
import { townSolids } from './townSolids';
import { buildingSignAt, townSignAt, townStands, type TownStand } from './townStands';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../../../..');

/** The ids a town lists, read from the menu's own registry: a place, or its sections where it lists those. */
function registryRows(): Map<string, string[]> {
    const towns = new Map<string, string[]>([['idea', ['create']], ['make', ['city']]]);
    let place: { id: string; stage: string; sections: boolean } | null = null;
    const add = (stage: string, id: string) => towns.set(stage, [...(towns.get(stage) ?? []), id]);
    for (const line of readFileSync(path.join(ROOT, 'frontend/src/lib/navPlaces.ts'), 'utf8').split('\n')) {
        const own = /^ {2}\{ id: '([\w-]+)', stage: '(\w+)'.*sections: \[/.exec(line), section = /^ {4}\{ id: '([\w-]+)', labelKey/.exec(line);
        if (own) {
            place = { id: own[1]!, stage: own[2]!, sections: line.includes('listSections: true') };
            if (!place.sections) add(place.stage, place.id);
        } else if (section && place?.sections) add(place.stage, `${place.id}.${section[1]!}`);
    }
    return towns;
}

const stand = (town: TownId, ids: readonly string[]): TownStand => {
    const towns: WorldTown[] = [{ id: town, name: town, hue: 'areaMake', places: ids.map((id) => ({ id, name: id, icon: 'apps', open: vi.fn() })) }];
    return townStands(townRows(towns))[0]!;
};

describe('the places of the towns', () => {
    const rows = registryRows();

    it('regression: the whole registry is read', () => {
        expect([...rows.keys()].sort()).toEqual(['admin', 'idea', 'make', 'measure', 'reach', 'run']);
        expect(rows.get('measure')).toHaveLength(5);
    });

    it.each([...rows])('regression: each place of %s has a model of its own, unlike its neighbours', (_town, ids) => {
        const models = ids.map(modelOf);
        for (const [i, model] of models.entries()) expect(model, ids[i]).not.toBe(APP_MODEL);
        expect(new Set(models).size).toBe(ids.length);
    });

    it('regression: an installed app is a tile with its own icon', () => {
        expect(modelOf('app:crm')).toBe(APP_MODEL);
        expect(modelOf('toString')).toBe(APP_MODEL);
        const calendar = iconPicture('calendar', 'rgb(1, 2, 3)');
        expect(calendar).toContain('rgb(1, 2, 3)');
        expect(calendar).not.toBe(iconPicture('mail', 'rgb(1, 2, 3)'));
        expect(new DOMParser().parseFromString(calendar, 'image/svg+xml').querySelector('parsererror')).toBeNull();
    });

    it.each([...new Set([...rows.values()].flat().map(modelOf)), APP_MODEL])('regression: the model "%s" stands on its lot and is painted by tokens', (model) => {
        const parts = buildingParts(model);
        expect(parts.length).toBeGreaterThanOrEqual(3);
        expect(buildingHeight(model)).toBeGreaterThan(0.5);
        for (const { x, z, tone } of parts) {
            expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThanOrEqual(TOWN_LOT / 2);
            expect(tone === 'hue' || Object.hasOwn(WORLD_TOKENS, tone)).toBe(true);
        }
    });
});

describe('a town', () => {
    it('regression: stands all its places, and a garden on every lot that is left', () => {
        const town = stand('measure', ['insights.overview', 'insights.ai']);
        expect(town.buildings).toHaveLength(2);
        expect(town.empty).toHaveLength(TOWN_SITES.measure.columns * TOWN_SITES.measure.rows - 2);
        const lawns = townSolids(town).filter(({ tone, shape }) => tone === 'townLeaf' && shape === 'box');
        expect(lawns.map(({ x, z }) => [x, z])).toEqual(town.empty.map(({ x, z }) => [x, z]));
    });

    it('regression: lies on a plate with a glowing rim in its own colour; Idea Town lies on the beach', () => {
        const rim = (town: TownStand) => townSolids(town).filter(({ tone, unlit, w }) => tone === 'areaMake' && unlit && w > TOWN_LOT);
        expect(rim(stand('make', ['projects']))).toHaveLength(1);
        const idea = stand('idea', ['create']);
        expect(rim(idea)).toEqual([]);
        expect(townSolids(idea).some(({ tone }) => tone === 'townSlab')).toBe(false);
    });

    it('regression: no sign hangs in front of a building: the town\'s is at its edge, a building\'s at its tile\'s', () => {
        const town = stand('run', ['money', 'people']), [, , edge] = townSignAt(town);
        expect(edge).toBeGreaterThan(town.z + town.depth / 2);
        for (const building of town.buildings) {
            const [x, y, z] = buildingSignAt(building);
            expect(x).toBe(building.x);
            expect(z).toBeGreaterThan(building.z + building.size * 0.35);
            expect(y).toBeLessThan(building.height);
        }
    });

    it('regression: Run and Measure have four lots side by side, as the design has', () => {
        for (const id of ['run', 'measure'] as const) expect(new Set(townLots(TOWN_SITES[id], 1).map(({ x }) => x)).size).toBe(4);
    });
});

it('regression: every material of the towns is defined in the dark and in the light theme', () => {
    const css = readFileSync(path.join(ROOT, 'packages/design-system/src/tokens.css'), 'utf8');
    for (const [, [token]] of Object.entries(WORLD_TOKENS).filter(([tone]) => tone.startsWith('town'))) {
        expect(css.split(`${token}:`).length - 1, token).toBeGreaterThanOrEqual(2);
    }
});

it('regression: the models stay split by town', () => {
    const models = path.join(HERE, 'models');
    for (const file of readdirSync(models)) expect(readFileSync(path.join(models, file), 'utf8').split('\n').length, file).toBeLessThanOrEqual(400);
});
