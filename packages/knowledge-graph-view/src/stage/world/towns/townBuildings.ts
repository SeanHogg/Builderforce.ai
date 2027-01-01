/**
 * What a town's buildings look like: a few forms, each a list of solids round the middle of its lot, its door to the south. Which
 * form a place gets is a lookup by its icon; an icon without one is a hall. A new look is one entry here. Design units, for a town
 * of scale 1. Pure.
 */

import type { WorldTone } from '../../../scene/themeTokens';
import type { Solid } from '../solids/InstancedSolids';

/** `hue` is the town's own colour; the rest are the world's built materials. */
export type BuildingTone = 'hue' | Extract<WorldTone, 'placePale' | 'placeWhite' | 'placeDark' | 'placeSteel' | 'placeTank' | 'lampLight'>;
export type BuildingPart = Solid<BuildingTone>;

const part = (shape: Solid['shape'], tone: BuildingTone, [x, y, z]: readonly [number, number, number], [w, h, d]: readonly [number, number, number]): BuildingPart =>
    ({ shape, tone, x, y, z, w, h, d });

/** A door and a lit window on either side of it, on a south wall at `z`. */
const front = (z: number, side: number): BuildingPart[] => [
    part('box', 'placeDark', [0, 0, z], [0.6, 1, 0.08]),
    part('box', 'lampLight', [-side, 0.6, z], [0.6, 0.5, 0.08]),
    part('box', 'lampLight', [side, 0.6, z], [0.6, 0.5, 0.08]),
];
const columns = (xs: readonly number[], z: number, h: number): BuildingPart[] => xs.map((x) => part('cyl', 'placeWhite', [x, 0.3, z], [0.3, h, 0.3]));

const FORMS = {
    /** A low hall under a flat roof. */
    hall: [part('box', 'placePale', [0, 0, 0], [3.4, 1.7, 2.6]), part('box', 'hue', [0, 1.7, 0], [3.8, 0.3, 3]), ...front(1.32, 1.05)],
    /** A house with a hipped roof and a chimney. */
    house: [part('box', 'placePale', [0, 0, 0], [2.9, 1.5, 2.9]), part('roof', 'hue', [0, 1.5, 0], [3.5, 1.4, 3.5]),
        part('box', 'placeDark', [0.9, 1.7, -0.6], [0.35, 1.3, 0.35]), ...front(1.47, 0.95)],
    /** A tower with its floors lit. */
    tower: [part('box', 'placePale', [0, 0, 0], [2.4, 4, 2.4]), part('box', 'hue', [0, 4, 0], [2.7, 0.35, 2.7]),
        ...[1.2, 2.1, 3].map((y) => part('box', 'lampLight', [0, y, 0], [2.48, 0.35, 2.48])), part('box', 'placeDark', [0, 0, 1.22], [0.7, 0.9, 0.08])],
    /** A shop with an awning over its window. */
    shop: [part('box', 'placePale', [0, 0, -0.3], [3.6, 1.9, 2.3]), part('box', 'placeSteel', [0, 1.9, -0.3], [3.7, 0.2, 2.4]),
        part('box', 'hue', [0, 1.35, 1.25], [3.8, 0.16, 1]), part('box', 'lampLight', [-0.7, 0.35, 0.87], [1.7, 0.85, 0.08]), part('box', 'placeDark', [1, 0, 0.87], [0.7, 1.1, 0.08])],
    /** Steps, a row of columns and a gable: where money and rules are kept. */
    bank: [part('box', 'placeWhite', [0, 0, 0], [3.8, 0.3, 3.2]), part('box', 'placePale', [0, 0.3, -0.5], [3, 1.6, 2]), ...columns([-1.4, -0.47, 0.47, 1.4], 1.1, 1.6),
        part('box', 'hue', [0, 1.9, 0], [3.7, 0.35, 3]), part('roof', 'placeWhite', [0, 2.25, 0], [2.6, 0.7, 2.6]), part('box', 'placeDark', [0, 0.3, 0.52], [0.7, 1.1, 0.08])],
    /** A workshop with two stacks. */
    works: [part('box', 'placeTank', [0, 0, 0], [3.6, 1.5, 2.6]), part('box', 'hue', [-0.9, 1.5, 0], [1.6, 0.6, 2.6]), part('box', 'hue', [0.9, 1.5, 0], [1.6, 0.35, 2.6]),
        part('cyl', 'placeSteel', [1.2, 1.5, -0.8], [0.45, 1.8, 0.45]), part('cyl', 'placeSteel', [0.5, 1.5, -0.8], [0.45, 1.4, 0.45]), ...front(1.32, 1.15)],
    /** Books laid on each other: what is known is kept here. */
    library: [part('box', 'hue', [0, 0, 0], [3.4, 0.7, 2.6]), part('box', 'placeWhite', [0.1, 0.7, 0], [3, 0.55, 2.4]), part('box', 'placeTank', [-0.1, 1.25, 0], [3.3, 0.6, 2.5]),
        part('box', 'hue', [0.15, 1.85, 0], [2.7, 0.55, 2.2]), part('box', 'placeDark', [0, 0, 1.32], [0.7, 1, 0.08])],
    /** A planning board on two posts, with a hut behind it. */
    planner: [part('box', 'placePale', [0, 0, -0.8], [2.8, 1.3, 1.6]), part('box', 'hue', [0, 1.3, -0.8], [3.1, 0.25, 1.9]),
        ...[-1.5, 1.5].map((x) => part('cyl', 'placeSteel', [x, 0, 0.7], [0.16, 2.9, 0.16])), part('box', 'placeWhite', [0, 1.1, 0.7], [3.2, 1.7, 0.12]),
        part('box', 'hue', [-0.95, 1.5, 0.78], [0.7, 1, 0.06]), part('box', 'lampLight', [0, 1.8, 0.78], [0.7, 0.7, 0.06]), part('box', 'placeTank', [0.95, 1.4, 0.78], [0.7, 1.1, 0.06])],
    /** A mast that sends: round house, pole and rings. */
    mast: [part('cyl', 'placePale', [0, 0, 0], [2.8, 1.2, 2.8]), part('cone', 'hue', [0, 1.2, 0], [3.2, 0.8, 3.2]), part('cyl', 'placeSteel', [0, 1.6, 0], [0.18, 3, 0.18]),
        ...[2.7, 3.4, 4.1].map((y, i) => part('cyl', 'hue', [0, y, 0], [1.3 - i * 0.35, 0.1, 1.3 - i * 0.35])), part('box', 'placeDark', [0, 0, 1.38], [0.7, 0.9, 0.1])],
} satisfies Record<string, readonly BuildingPart[]>;

export type BuildingForm = keyof typeof FORMS;

const FORM_OF_ICON: Readonly<Record<string, BuildingForm>> = {
    canvas: 'planner', project: 'planner', people: 'house', person: 'house', knowledge: 'library', folder: 'library', quality: 'works', tools: 'works', code: 'tower',
    message: 'shop', cart: 'shop', mail: 'shop', billing: 'bank', shield: 'bank', admin: 'bank', briefcase: 'tower', insights: 'tower', megaphone: 'mast',
};

export function formOf(icon: string | undefined): BuildingForm {
    return icon !== undefined && Object.hasOwn(FORM_OF_ICON, icon) ? FORM_OF_ICON[icon]! : 'hall';
}

export const buildingParts = (form: BuildingForm): readonly BuildingPart[] => FORMS[form];

const HEIGHTS = Object.fromEntries(Object.entries(FORMS).map(([form, parts]) => [form, Math.max(...parts.map(({ y, h }) => y + h))])) as Record<BuildingForm, number>;

export const buildingHeight = (form: BuildingForm): number => HEIGHTS[form];
