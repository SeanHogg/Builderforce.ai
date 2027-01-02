/**
 * A placement as it crosses from the worker: what is a long list of numbers goes as one buffer, which is handed over and not copied
 * (`transferablesOf`), and what the other side can work out again is left out.
 */

import type { LevelDescriptor, Placement } from '../stage/types';

type Plane = Placement['planes'][number];
type CityGround = NonNullable<Placement['cityGround']>[number];
const kinds: readonly Plane['kind'][] = ['band', 'partition', 'lifeline', 'room', 'disc'];
/** min (3), max (3), kind, tone, edge, wireframe, tint tone, tint strength, tint pulse, dim. NaN = absent. */
const STRIDE = 14;

type Child = LevelDescriptor['children'][number];
/** A child's numbers, in the order they lie in the buffer. */
const CHILD_NUMBERS = ['slot', 'w', 'd', 'h', 'files', 'minis'] as const satisfies readonly (keyof Child)[];
type WireLevel = Omit<LevelDescriptor, 'children'> & { children: Omit<Child, (typeof CHILD_NUMBERS)[number]>[]; numbers: Float64Array };

/** x, z, w, d, the place of its district in the list, the place of its mark among the children, and how much of the id before it its own begins with. NaN = absent. */
const GROUND_STRIDE = 7;
/** `ids`: what is left of each. `names`: null where its mark has the same. */
interface WireGround { ids: string[]; names: (string | null)[]; numbers: Float64Array }

export type WirePlacement = Omit<Placement, 'planes' | 'level' | 'cityGround'> & { planes: Plane[] | Float64Array; level?: WireLevel; cityGround?: WireGround };

/** Transfer the many boxes of a city as one buffer. Preserve double-precision coordinates. */
function packPlanes(source: Placement['planes']): Plane[] | Float64Array {
    if (source.length < 4) return source;
    const planes = new Float64Array(source.length * STRIDE);
    source.forEach((plane, i) => {
        const at = i * STRIDE;
        planes.set(plane.min, at);
        planes.set(plane.max, at + 3);
        planes[at + 6] = kinds.indexOf(plane.kind);
        planes[at + 7] = plane.tone;
        planes[at + 8] = plane.edge ?? NaN;
        planes[at + 9] = plane.wireframe === undefined ? NaN : Number(plane.wireframe);
        planes[at + 10] = plane.tint?.tone ?? NaN;
        planes[at + 11] = plane.tint?.strength ?? NaN;
        planes[at + 12] = plane.tint ? Number(plane.tint.pulse) : NaN;
        planes[at + 13] = plane.dim ?? NaN;
    });
    return planes;
}

function unpackPlanes(packed: WirePlacement['planes']): Plane[] {
    if (Array.isArray(packed)) return packed;
    const planes: Plane[] = [];
    for (let at = 0; at < packed.length; at += STRIDE) {
        const edge = packed[at + 8]!, outline = packed[at + 9]!, tint = packed[at + 10]!, dim = packed[at + 13]!;
        planes.push({
            min: [packed[at]!, packed[at + 1]!, packed[at + 2]!],
            max: [packed[at + 3]!, packed[at + 4]!, packed[at + 5]!],
            kind: kinds[packed[at + 6]!]!, tone: packed[at + 7]!,
            ...(!Number.isNaN(edge) ? { edge } : {}),
            ...(!Number.isNaN(outline) ? { wireframe: Boolean(outline) } : {}),
            ...(!Number.isNaN(tint) ? { tint: { tone: tint, strength: packed[at + 11]!, pulse: Boolean(packed[at + 12]) } } : {}),
            ...(!Number.isNaN(dim) ? { dim } : {}),
        });
    }
    return planes;
}

function packLevel(level: LevelDescriptor): WireLevel {
    const numbers = new Float64Array(level.children.length * CHILD_NUMBERS.length);
    const children = level.children.map(({ slot, w, d, h, files, minis, ...named }, i) => {
        numbers.set([slot, w, d, h, files, minis], i * CHILD_NUMBERS.length);
        return named;
    });
    return { ...level, children, numbers };
}

function unpackLevel({ numbers, children, ...level }: WireLevel): LevelDescriptor {
    return { ...level, children: children.map((named, i) => {
        const [slot, w, d, h, files, minis] = numbers.subarray(i * CHILD_NUMBERS.length, (i + 1) * CHILD_NUMBERS.length) as unknown as [number, number, number, number, number, number];
        return { ...named, slot, w, d, h, files, minis };
    }) };
}

/** How many characters two texts begin with alike. */
function shared(a: string, b: string): number {
    let same = 0;
    while (same < a.length && same < b.length && a[same] === b[same]) same += 1;
    return same;
}

/** A building's mark is always a child of the level, and its district always in the list: both are sent as a place in those. */
function packGround(ground: readonly CityGround[], children: readonly Child[]): WireGround {
    const numbers = new Float64Array(ground.length * GROUND_STRIDE);
    const placeOf = new Map(ground.map(({ id }, i) => [id, i])), childOf = new Map(children.map(({ key }, i) => [key, i]));
    const names: WireGround['names'] = [];
    const ids = ground.map(({ id, name, key, district, x, z, w, d }, i) => {
        const child = key === undefined ? NaN : childOf.get(key) ?? NaN, same = i ? shared(ground[i - 1]!.id, id) : 0;
        names.push(children[child]?.name === name ? null : name);
        numbers.set([x, z, w, d, district === undefined ? NaN : placeOf.get(district) ?? NaN, child, same], i * GROUND_STRIDE);
        return id.slice(same);
    });
    return { ids, names, numbers };
}

function unpackGround({ ids, names, numbers }: WireGround, children: readonly Child[]): CityGround[] {
    const ground: CityGround[] = [];
    ids.forEach((rest, i) => {
        const at = i * GROUND_STRIDE, district = ground[numbers[at + 4]!], child = children[numbers[at + 5]!];
        ground.push({
            id: (ground[i - 1]?.id ?? '').slice(0, numbers[at + 6]!) + rest, name: names[i] ?? child?.name ?? '',
            x: numbers[at]!, z: numbers[at + 1]!, w: numbers[at + 2]!, d: numbers[at + 3]!,
            ...(district ? { district: district.id } : {}), ...(child ? { key: child.key } : {}),
        });
    });
    return ground;
}

export function packPlacement({ planes, level, cityGround, ...scene }: Placement): WirePlacement {
    return {
        ...scene, planes: packPlanes(planes),
        ...(level ? { level: packLevel(level) } : {}),
        ...(cityGround ? { cityGround: packGround(cityGround, level?.children ?? []) } : {}),
    };
}

export function unpackPlacement({ planes, level: packed, cityGround, ...scene }: WirePlacement): Placement {
    const level = packed && unpackLevel(packed);
    return {
        ...scene, planes: unpackPlanes(planes),
        ...(level ? { level } : {}),
        ...(cityGround ? { cityGround: unpackGround(cityGround, level?.children ?? []) } : {}),
    };
}
