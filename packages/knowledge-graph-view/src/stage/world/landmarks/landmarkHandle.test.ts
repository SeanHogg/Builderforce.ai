import { describe, expect, it, vi } from 'vitest';
import { Group, Mesh, BoxGeometry, MeshBasicMaterial } from 'three';
import { readHandleTag } from '../../interaction/affordances';
import { kindOfPlace } from '../placeRegistry';
import { tagTargets } from '../../interaction/targets';
import { landmarkAnchors } from './landmarkSites';
import { landmarkHandle } from './landmarkHandle';

const places = [
    { id: 'canvas:launch', title: 'Launch', landmark: 'launch' as const },
    { id: 'tour', title: 'Presentation', landmark: 'launch' as const },
    { id: 'site:sources', title: 'Sources', landmark: 'sources' as const },
    { id: 'object:g', title: 'Run', landmark: 'game' as const },
];

describe('landmark interaction tags', () => {
    it('regression: every landmark group is tagged with its place row, so badges, selection and halos cover it', () => {
        const anchors = landmarkAnchors(places, 1);
        const root = new Group();
        for (const anchor of anchors) {
            const group = new Group();
            group.userData = landmarkHandle(anchor, false, null);
            group.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()));
            group.position.set(...anchor.position);
            root.add(group);
        }
        root.updateMatrixWorld(true);
        const targets = tagTargets(root, places);
        expect(targets.map((t) => [t.key, t.source])).toEqual([['site:sources', 'place'], ['canvas:launch', 'place'], ['object:g', 'place']]);
        expect(targets.find((t) => t.key === 'canvas:launch')!.name).toBe('Launch · Presentation');
    });

    it('regression: the sources mast is highlighted while an agent reads there; a running row says so', () => {
        const [sources] = landmarkAnchors([places[2]!], 1);
        expect(readHandleTag(landmarkHandle(sources!, true, null))!.highlight).toBe(true);
        expect(readHandleTag(landmarkHandle(sources!, false, null))!.highlight).toBeUndefined();
        const [launch] = landmarkAnchors(places.slice(0, 2), 1);
        expect(readHandleTag(landmarkHandle(launch!, true, null))!.highlight).toBeUndefined();
        const game = landmarkAnchors([places[3]!], 1)[0]!;
        expect(readHandleTag(landmarkHandle(game, false, { run: { 'object:g': 'running' } }))!.running).toBe(true);
    });

    it('regression: with a host action port a landmark carries Run / Stop and Publish through it', () => {
        const placeAction = vi.fn();
        const game = landmarkAnchors([places[3]!], 1)[0]!;
        const tag = readHandleTag(landmarkHandle(game, false, { placeAction, run: { 'object:g': 'running' } }))!;
        tag.actions!.run!();
        tag.actions!.publish!();
        expect(placeAction.mock.calls).toEqual([['object:g', 'stop'], ['object:g', 'publish']]);
    });

    it('regression: games, scenes, 3D worlds and the App kiosk get their own kinds', () => {
        expect(kindOfPlace({ id: 'object:g', title: 'Run', landmark: 'game' })).toBe('game');
        expect(kindOfPlace({ id: 'object:s', title: 'Tour', landmark: 'scene' })).toBe('creation');
        expect(kindOfPlace({ id: 'object:w', title: 'Island', landmark: 'world3d' })).toBe('creation');
        expect(kindOfPlace({ id: 'canvas:app', title: 'App', landmark: 'app' })).toBe('app');
    });
});
