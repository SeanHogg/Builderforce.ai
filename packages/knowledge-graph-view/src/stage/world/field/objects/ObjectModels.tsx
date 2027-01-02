/**
 * The board's objects as the design's models (`modelParts.ts`), each on its platform in the rectangle a person gave it, with its
 * rim and the glow under it in the colour of its kind. A selected object's rim is thicker and its glow wider. Every copy of a part is
 * one draw (`ObjectCopies`); what a person points at is a box of its own (`PlaceTarget`).
 */

import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Group } from 'three';
import type { WorldColors } from '../../../../scene/themeTokens';
import { U } from '../../../../compute/tasks/placement/levelGeometry';
import type { StageBus } from '../../../anchor/stageBus';
import { useStageFrame } from '../../../interaction/project';
import { composeInstance } from '../../instanceMatrix';
import { PlaceTarget } from '../../PlaceTarget';
import { paintMerged } from '../../solids/mergeSolids';
import { useUnlitMaterial, useWorldMaterial } from '../../worldMaterial';
import type { FieldObject } from '../fieldObjects';
import type { FieldPreview } from '../fieldPreview';
import { GROUND_ORDER } from '../groundOrder';
import { glowGeometry, modelLayers } from './modelGeometry';
import { glowRadii, MODEL_TURN, objectBoxes, objectScale } from './objectFootprint';
import { lookOf } from './objectLooks';
import { modelTones, OBJECT_MODELS, PLATFORM, PLATFORM_PARTS, RIM, RIM_PARTS, type ModelPart, type ObjectModelName } from './modelParts';
import { ObjectCopies, type PlaceCopy } from './ObjectCopies';

const PAINTED = { vertexColors: true } as const;
const GLOWING = { vertexColors: true, transparent: true, depthWrite: false, toneMapped: false } as const;
/** Over a session's ground and under everything else. */
const GLOW_Y = 0.03;
/** The smallest parts, and the parts that make a model out, are this large in a model of the design's own size. */
const SMALL_PART = 0.1, MODEL_PART = 0.2;
/** Parts are drawn while they are this many pixels. */
const PART_PX = 1;

/** What is drawn only from so near that a part this large, in design units, is seen. Null: from anywhere. */
function FromNear({ bus, part, children }: { bus: StageBus; part: number | null; children: ReactNode }) {
    const group = useRef<Group>(null);
    useStageFrame(bus, ({ pxPerWorld }) => {
        const shown = part === null || pxPerWorld * U * part >= PART_PX;
        if (!group.current || group.current.visible === shown) return;
        group.current.visible = shown;
        bus.invalidate();
    });
    return <group ref={group}>{children}</group>;
}

const placePlatform: PlaceCopy = (at) => composeInstance(at.x, 0, at.z, 0, at.width / PLATFORM.width, objectScale(at), at.depth / PLATFORM.depth);
const placeModel: PlaceCopy = (at) => { const scale = objectScale(at); return composeInstance(at.x, PLATFORM.top * scale, at.z, MODEL_TURN, scale); };

/** The objects by the model they stand as, in the order the models first come. */
export function byModel(objects: readonly FieldObject[]): Map<ObjectModelName, FieldObject[]> {
    const groups = new Map<ObjectModelName, FieldObject[]>();
    for (const object of objects) {
        const { model } = lookOf(object.at.kind), group = groups.get(model);
        if (group) group.push(object); else groups.set(model, [object]);
    }
    return groups;
}

interface Shared { world: WorldColors; preview: FieldPreview; shadows: boolean; tint: (object: FieldObject) => string }

/** One model's meshes, for all the objects that stand as it. */
function ModelCopies({ name, parts, objects, place, bus, world, preview, shadows, tint }: Shared & { name: string; parts: readonly ModelPart[]; objects: readonly FieldObject[]; place: PlaceCopy; bus: StageBus }) {
    const layers = useMemo(() => modelLayers(parts), [parts]);
    useEffect(() => () => { for (const { merged } of layers) merged.geometry.dispose(); }, [layers]);
    useLayoutEffect(() => {
        const tones = modelTones(world);
        for (const { merged } of layers) paintMerged(merged, tones);
        bus.invalidate();
    }, [layers, world, bus]);
    const lit = useWorldMaterial(undefined, PAINTED), unlit = useUnlitMaterial(PAINTED);
    const drawn = (of: typeof layers) => of.map((layer) => <ObjectCopies key={layer.key} name={`${name}-${layer.key}`} geometry={layer.merged.geometry} material={layer.unlit ? unlit : lit}
        objects={objects} preview={preview} place={place} tint={layer.own ? tint : undefined} casts={!layer.unlit && shadows} receives={!layer.unlit} />);
    return <>{drawn(layers.filter((layer) => !layer.small))}<FromNear bus={bus} part={SMALL_PART}>{drawn(layers.filter((layer) => layer.small))}</FromNear></>;
}

function Glows({ objects, preview, tint, place }: Pick<Shared, 'preview' | 'tint'> & { objects: readonly FieldObject[]; place: PlaceCopy }) {
    const geometry = useMemo(glowGeometry, []);
    useEffect(() => () => geometry.dispose(), [geometry]);
    return <ObjectCopies name="world-objects-glow" geometry={geometry} material={useUnlitMaterial(GLOWING)} objects={objects} preview={preview} place={place} tint={tint} order={GROUND_ORDER.glow} />;
}

export interface ObjectModelsProps {
    bus: StageBus;
    /** The objects drawn as models. Keep the list between renders. */
    objects: readonly FieldObject[];
    selected: readonly string[];
    preview: FieldPreview;
    world: WorldColors;
    shadows: boolean;
    /** False: they are only looked at, and a press on one is a press on the ground it stands on. */
    pointable?: boolean;
    /** They are the background: none glows, and from afar each is its platform with its rim, without the model on it. */
    plain?: boolean;
}

export function ObjectModels({ bus, objects, selected, preview, world, shadows, pointable = true, plain = false }: ObjectModelsProps) {
    const models = useMemo(() => byModel(objects), [objects]);
    // A hidden object on show is faint (`faint.ts`): its veil does not reach as far as a glow, so it has none.
    const lit = useMemo(() => objects.filter(({ at }) => !at.hidden), [objects]);
    const { placeRim, placeGlow } = useMemo((): Record<'placeRim' | 'placeGlow', PlaceCopy> => {
        const picked = new Set(selected);
        return {
            placeRim: (at, { row }) => {
                const scale = objectScale(at);
                return composeInstance(at.x, RIM.y * scale, at.z, 0, at.width / PLATFORM.width, (picked.has(row.id) ? RIM.selected : RIM.plain) * scale, at.depth / PLATFORM.depth);
            },
            placeGlow: (at, { row }) => { const { x, z } = glowRadii(at, picked.has(row.id)); return composeInstance(at.x, GLOW_Y, at.z, 0, x, 1, z); },
        };
    }, [selected]);
    const shared = useMemo((): Shared => ({ world, preview, shadows, tint: ({ at }) => world[lookOf(at.kind).tone] }), [world, preview, shadows]);
    if (!objects.length) return null;
    return <>
        {!plain && lit.length > 0 && <Glows objects={lit} preview={preview} tint={shared.tint} place={placeGlow} />}
        <ModelCopies name="world-objects-platform" bus={bus} parts={PLATFORM_PARTS} objects={objects} place={placePlatform} {...shared} />
        <ModelCopies name="world-objects-rim" bus={bus} parts={RIM_PARTS} objects={objects} place={placeRim} {...shared} />
        <FromNear bus={bus} part={plain ? MODEL_PART : null}>
            {[...models].map(([model, own]) => <ModelCopies key={model} name={`world-objects-${model}`} bus={bus} parts={OBJECT_MODELS[model]} objects={own} place={placeModel} {...shared} />)}
        </FromNear>
        {pointable && objects.map(({ row, at }) => <PlaceTarget key={row.id} row={row} x={at.x} z={at.z} {...objectBoxes(at)} />)}
    </>;
}
