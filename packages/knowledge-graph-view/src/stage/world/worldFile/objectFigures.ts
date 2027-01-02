/**
 * The board's objects for a 3D file, each standing as the model of its kind on its platform, in its own colour (`../field/objects`).
 * Every model is in the file once for each colour; each object is a part of its own that shows it. The more objects there are, the
 * plainer the models get, so that the file stays one that opens. Design units. Pure.
 */

import { Color } from 'three';
import type { WorldColors } from '../../../scene/themeTokens';
import type { FieldObject } from '../field/fieldObjects';
import { MODEL_TURN, objectHeight, objectScale } from '../field/objects/objectFootprint';
import { lookOf } from '../field/objects/objectLooks';
import { isOwn, modelTones, OBJECT_MODELS, PLATFORM, PLATFORM_PARTS, RIM, RIM_PARTS, type ModelPart, type ModelTone } from '../field/objects/modelParts';
import { mergeSolids } from '../solids/mergeSolids';
import type { ModelBuilder } from './modelBuilder';

/** The triangles all the objects may have together: what is left of a file is for the rest of the World and the office. */
const MOST_TRIANGLES = 300_000;
/** From so many on, a model is one mesh: its lights are painted like the rest of it. */
const MANY = 300;

/** A part with as few sides as it can have. */
const plain = ({ round: _round, ...part }: ModelPart): ModelPart =>
    (part.shape === 'ball' || part.shape === 'dome' ? { ...part, shape: 'rock' } : part.shape === 'cyl' || part.shape === 'cone' ? { ...part, sides: 6 } : part);

/** From all of a model to the least that still shows what it is. */
const DETAIL: readonly ((parts: readonly ModelPart[]) => readonly ModelPart[])[] = [
    (parts) => parts,
    (parts) => parts.filter(({ small }) => !small),
    (parts) => parts.filter(({ small }) => !small).map(plain),
];

function trianglesIn(parts: readonly ModelPart[]): number {
    const { geometry } = mergeSolids(parts), triangles = geometry.index!.count / 3;
    geometry.dispose();
    return triangles;
}

/** The first detail all these objects fit in, else the plainest. */
function detailFor(objects: readonly FieldObject[]): (parts: readonly ModelPart[]) => readonly ModelPart[] {
    const uses = new Map<keyof typeof OBJECT_MODELS, number>();
    for (const { at } of objects) { const { model } = lookOf(at.kind); uses.set(model, (uses.get(model) ?? 0) + 1); }
    return DETAIL.find((detail) => {
        let all = trianglesIn(detail([...PLATFORM_PARTS, ...RIM_PARTS])) * objects.length;
        for (const [model, count] of uses) all += trianglesIn(detail(OBJECT_MODELS[model])) * count;
        return all <= MOST_TRIANGLES;
    }) ?? DETAIL.at(-1)!;
}

/** The model's tones with the object's own colour in the place of the greys that stand for it. */
function tonesOf(greys: Readonly<Record<ModelTone, string>>, own: string): Record<ModelTone, string> {
    const tint = new Color(own), shade = new Color();
    return Object.fromEntries(Object.entries(greys).map(([tone, css]) => [tone, isOwn(tone as ModelTone) ? `#${shade.set(css).multiply(tint).getHexString()}` : css])) as Record<ModelTone, string>;
}

/** `builderFor`: the model the next object goes into. */
export function addObjects(objects: readonly FieldObject[], world: WorldColors, nameOf: (object: FieldObject) => string, builderFor: () => ModelBuilder): void {
    if (!objects.length) return;
    const many = objects.length > MANY, greys = modelTones(world), tones = new Map<string, Record<ModelTone, string>>(), detail = detailFor(objects);
    const made = (parts: readonly ModelPart[]) => detail(parts).map((part) => (many ? { ...part, unlit: false } : part));
    const platform = made(PLATFORM_PARTS), rim = made(RIM_PARTS), models = new Map<string, readonly ModelPart[]>();
    for (const object of objects) {
        const { at } = object, { model, tone } = lookOf(at.kind), scale = objectScale(at), builder = builderFor();
        const own = tones.get(tone) ?? tonesOf(greys, world[tone]), parts = models.get(model) ?? made(OBJECT_MODELS[model]);
        tones.set(tone, own);
        models.set(model, parts);
        const node = builder.node(nameOf(object), { at: [at.x, 0, at.z] }), across = at.width / PLATFORM.width, along = at.depth / PLATFORM.depth;
        builder.covers(Math.max(Math.abs(at.x) + at.width / 2, Math.abs(at.z) + at.depth / 2), objectHeight(at));
        builder.solids(node, platform, own, { scale: [across, scale, along] }, `platform|${tone}`);
        builder.solids(node, rim, own, { at: [0, RIM.y * scale, 0], scale: [across, RIM.plain * scale, along] }, `rim|${tone}`);
        builder.solids(node, parts, own, { at: [0, PLATFORM.top * scale, 0], yaw: MODEL_TURN, scale: [scale, scale, scale] }, `${model}|${tone}`);
    }
}
