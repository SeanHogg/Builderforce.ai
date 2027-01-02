/** What each object on the board stands as, how it fills its rectangle, and how few draws a whole board takes. */
import { describe, expect, it } from 'vitest';
import { CREATION_OBJECT_KINDS } from '@builderforce/creation-canvas-contract';
import { WORLD_TOKENS, type WorldColors } from '../../../../scene/themeTokens';
import type { AgentWorldLandmark } from '../../../../viewSpec/agentWorldTypes';
import { veilsOf } from '../faint';
import { fieldObjects } from '../fieldObjects';
import { glowGeometry, modelLayers } from './modelGeometry';
import { isOwn, MODEL_HEIGHTS, modelTones, OBJECT_MODELS, PLATFORM, PLATFORM_PARTS, type ModelPart, type ObjectModelName } from './modelParts';
import { glowRadii, MODEL_TURN, objectHeight, objectScale } from './objectFootprint';
import { lookOf, OBJECT_LOOKS, PLAIN_LOOK } from './objectLooks';
import { byModel } from './ObjectModels';

const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, '#123456'])) as WorldColors;
const models = Object.entries(OBJECT_MODELS) as [string, readonly ModelPart[]][];
const row = (id: string, kind?: string, hidden?: boolean) =>
    ({ id, title: id, landmark: 'card' as AgentWorldLandmark, object: { x: 0, z: 0, width: PLATFORM.width, depth: PLATFORM.depth, ...(kind && { kind }), ...(hidden && { hidden }) } });

describe('the look of a kind', () => {
    it('regression: every kind a board can hold has a model and a colour of the World', () => {
        for (const kind of CREATION_OBJECT_KINDS) {
            const { model, tone } = lookOf(kind);
            expect(Object.hasOwn(OBJECT_LOOKS, kind), kind).toBe(true);
            expect(OBJECT_MODELS[model].length, kind).toBeGreaterThan(0);
            expect(WORLD_TOKENS[tone], kind).toBeTruthy();
        }
    });

    it('regression: the design\'s own objects stand as their own models', () => {
        expect(['dataset', 'chart', 'document', 'chat', 'website'].map((kind) => lookOf(kind).model)).toEqual(['discs', 'bars', 'sheets', 'bubble', 'screen']);
    });

    it('a kind nobody said, or one that is no kind, is the plain one', () => {
        for (const kind of [undefined, 'not-a-kind', 'toString']) expect(lookOf(kind)).toBe(PLAIN_LOOK);
    });

    it('the objects are gathered by model, each in its order', () => {
        const objects = [...fieldObjects([row('a', 'chart'), row('b', 'document'), row('c', 'chart')]).values()];
        expect([...byModel(objects)].map(([model, own]) => [model, own.map((object) => object.row.id)])).toEqual([['bars', ['a', 'c']], ['sheets', ['b']]]);
    });
});

describe('the models', () => {
    it.each(models)('%s stands on its platform and is as high as the height that is said', (name, parts) => {
        for (const part of parts) {
            expect(part.y).toBeGreaterThanOrEqual(-1e-9);
            expect(Math.abs(part.x) + part.w / 2).toBeLessThanOrEqual(PLATFORM.width / 2);
        }
        expect(Math.max(...parts.map(({ y, h }) => y + h))).toBe(MODEL_HEIGHTS[name as ObjectModelName]);
    });

    it.each(models)('regression: %s, turned as it is drawn, stays over its platform, so its name, rim and hit box fit what is seen', (_name, parts) => {
        for (const { merged } of modelLayers(parts)) {
            merged.geometry.rotateY(MODEL_TURN).computeBoundingBox();
            const box = merged.geometry.boundingBox!;
            expect(Math.max(-box.min.x, box.max.x)).toBeLessThanOrEqual(PLATFORM.width / 2);
            expect(Math.max(-box.min.z, box.max.z)).toBeLessThanOrEqual(PLATFORM.depth / 2);
            merged.geometry.dispose();
        }
    });

    it.each([...models, ['platform', PLATFORM_PARTS] as [string, readonly ModelPart[]]])('regression: %s is at most four draws, with every part in one of them', (_name, parts) => {
        const layers = modelLayers(parts);
        expect(layers.length).toBeLessThanOrEqual(4);
        expect(layers.reduce((count, { merged }) => count + merged.parts.length, 0)).toBe(parts.length);
        for (const { own, unlit, small, merged } of layers) {
            for (const { solid } of merged.parts) expect([isOwn(solid.tone), solid.unlit === true, (solid as ModelPart).small === true]).toEqual([own, unlit, small]);
            merged.geometry.dispose();
        }
    });

    it('a shade of the object\'s colour is a grey, lightest for the colour itself; the rest are the World\'s', () => {
        const tones = modelTones(world), light = (css: string) => parseInt(css.slice(1, 3), 16);
        expect(tones.own).toBe('#ffffff');
        expect(light(tones.ownMid)).toBeGreaterThan(light(tones.ownDeep));
        expect(tones.objectBase).toBe('#123456');
    });

    it('the glow is strongest in its middle and nothing at its edge', () => {
        const glow = glowGeometry(), tones = glow.getAttribute('color');
        expect(tones.getW(0)).toBeGreaterThan(0);
        for (let i = 1; i < tones.count; i += 1) expect(tones.getW(i)).toBe(0);
        glow.dispose();
    });
});

describe('an object in its rectangle', () => {
    it('regression: the model grows with the smaller side only, and not past its limit', () => {
        expect(objectScale(PLATFORM)).toBe(1);
        expect(objectScale({ width: PLATFORM.width * 4, depth: PLATFORM.depth })).toBe(1);
        expect(objectScale({ width: PLATFORM.width / 2, depth: PLATFORM.depth })).toBe(0.5);
        expect(objectScale({ width: 500, depth: 500 })).toBe(objectScale({ width: 900, depth: 900 }));
    });

    it('regression: what a person points at is as high as the model of its kind', () => {
        for (const kind of ['chart', 'dataset', 'document', undefined]) {
            expect(objectHeight({ ...PLATFORM, ...(kind && { kind }) })).toBeCloseTo(PLATFORM.top + MODEL_HEIGHTS[lookOf(kind).model]);
        }
        expect(objectHeight({ ...PLATFORM, kind: 'dataset' })).toBeLessThan(objectHeight({ ...PLATFORM, kind: 'chart' }));
    });

    it('a selected object glows wider, and both reach past it', () => {
        const plain = glowRadii(PLATFORM, false), selected = glowRadii(PLATFORM, true);
        expect(plain.x).toBeGreaterThan(PLATFORM.width / 2);
        expect(selected.x).toBeGreaterThan(plain.x);
        expect(selected.z).toBeGreaterThan(plain.z);
    });

    it('regression: the veil over a hidden object is higher than its model', () => {
        expect(veilsOf(fieldObjects([row('a', 'chart', true)]))[0]!.size[1]).toBeGreaterThan(objectHeight({ ...PLATFORM, kind: 'chart' }));
    });
});
