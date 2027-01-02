// @vitest-environment jsdom
/** What a board object gives the pointer and the light: two boxes of one tag, and a glow only while it is not hidden. */
import { render } from '@testing-library/react';
import { BoxGeometry, Group, Mesh, Ray, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { WORLD_TOKENS, type WorldColors } from '../../../../scene/themeTokens';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../../compute/tasks/placement/levelGeometry';
import type { StageBus } from '../../../anchor/stageBus';
import { hoverTargetOn } from '../../../interaction/hoverPick';
import { tagTargets } from '../../../interaction/targets';
import { placeHandle } from '../../placeHandle';
import type { TargetSize } from '../../PlaceTarget';
import { fieldObjects } from '../fieldObjects';
import { FieldPreview } from '../fieldPreview';
import { objectBoxes, objectHeight } from './objectFootprint';
import { PLATFORM } from './modelParts';
import { ObjectModels } from './ObjectModels';

const drawn = vi.hoisted(() => ({ copies: new Map<string, string[]>(), targets: new Map<string, unknown>() }));
vi.mock('./ObjectCopies', () => ({
    ObjectCopies: ({ name, objects }: { name: string; objects: readonly { row: { id: string } }[] }) => { drawn.copies.set(name, objects.map(({ row }) => row.id)); return null; },
}));
vi.mock('../../PlaceTarget', () => ({
    PlaceTarget: ({ row, w, h, d, middle }: TargetSize & { row: { id: string }; middle?: TargetSize }) => { drawn.targets.set(row.id, { w, h, d, middle }); return null; },
}));

const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, '#123456'])) as WorldColors;
const bus = { projector: null, invalidate: () => undefined, onFrame: () => () => undefined } as unknown as StageBus;
const wide = { x: 0, z: 0, width: PLATFORM.width * 4, depth: PLATFORM.depth };
const row = (id: string, over: object = {}) => ({ id, title: id, landmark: 'card' as const, object: { ...wide, ...over } });

function draw(rows: ReturnType<typeof row>[]) {
    drawn.copies.clear();
    drawn.targets.clear();
    render(<ObjectModels bus={bus} objects={[...fieldObjects(rows).values()]} selected={[]} preview={new FieldPreview(() => undefined)} world={world} shadows={false} />);
}

it('regression: a hidden object on show has no glow, and keeps its platform', () => {
    draw([row('plain'), row('hidden', { hidden: true })]);
    expect(drawn.copies.get('world-objects-glow')).toEqual(['plain']);
    expect([...drawn.copies].some(([name, ids]) => name.startsWith('world-objects-platform') && ids.includes('hidden'))).toBe(true);
    draw([row('hidden', { hidden: true })]);
    expect(drawn.copies.has('world-objects-glow')).toBe(false);
});

it('regression: objects that are only looked at are drawn whole and have nothing to point at', () => {
    drawn.copies.clear();
    drawn.targets.clear();
    render(<ObjectModels bus={bus} objects={[...fieldObjects([row('there')]).values()]} selected={[]} preview={new FieldPreview(() => undefined)} world={world} shadows={false} pointable={false} />);
    expect(drawn.copies.get('world-objects-glow')).toEqual(['there']);
    expect(drawn.targets.size).toBe(0);
});

it('regression: in the background none glows, and from afar each is its platform and its rim alone, with its model again from nearer', () => {
    drawn.copies.clear();
    const frames = new Set<(projector: Projector) => void>();
    const far = { ...bus, onFrame: (fn: (projector: Projector) => void) => { frames.add(fn); return () => frames.delete(fn); } } as unknown as StageBus;
    const { container } = render(<ObjectModels bus={far} objects={[...fieldObjects([row('there')]).values()]} selected={[]} preview={new FieldPreview(() => undefined)} world={world} shadows={false} pointable={false} plain />);
    // An element stands in for each group. The models' own is the only one with another inside it.
    const models = container.querySelector('group group')!.parentElement as unknown as Group;
    const seenAt = (px: number) => { for (const fn of frames) fn({ pxPerWorld: px / U } as Projector); return models.visible; };
    expect(drawn.copies.has('world-objects-glow')).toBe(false);
    expect([...drawn.copies.keys()].some((name) => name.startsWith('world-objects-platform'))).toBe(true);
    expect(seenAt(3)).toBe(false);
    // The World's overview, on a small stage and on a large one.
    expect(seenAt(6.5)).toBe(true);
    expect(seenAt(11)).toBe(true);
});

it('regression: an object is pointed at by its platform and its model, not by the air over the platform\'s ends', () => {
    const it = row('wide');
    draw([it]);
    expect(drawn.targets.get('wide')).toEqual(objectBoxes(it.object));

    const { middle, ...platform } = objectBoxes(it.object), group = new Group(), scene = new Group();
    group.userData = placeHandle(it, undefined, { apart: true });
    for (const { w, h, d } of [platform, middle]) {
        const mesh = new Mesh(new BoxGeometry(1, 1, 1));
        mesh.position.set(0, h / 2, 0);
        mesh.scale.set(w, h, d);
        group.add(mesh);
    }
    scene.add(group);
    scene.updateMatrixWorld(true);
    const targets = tagTargets(scene, [it]), high = objectHeight(it.object);
    // One target, whose rim goes round all of it.
    expect(targets).toHaveLength(1);
    expect(targets[0]!.max[0]).toBeCloseTo(wide.width / 2);
    expect(targets[0]!.max[1]).toBeCloseTo(high);

    const north = (x: number, y: number) => hoverTargetOn(new Ray(new Vector3(x, y, 100), new Vector3(0, 0, -1)), targets)?.key;
    const end = wide.width / 2 - 0.5;
    expect(north(0, high * 0.9)).toBe('wide');
    expect(north(end, PLATFORM.top / 2)).toBe('wide');
    expect(north(end, high * 0.9)).toBeUndefined();
});
