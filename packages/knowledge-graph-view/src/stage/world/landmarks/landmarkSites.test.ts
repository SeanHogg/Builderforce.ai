import { describe, expect, it } from 'vitest';
import { LANDMARK_KINDS, LANDMARK_SITES, PER_ROW_STEP, isLandmarkKind, landmarkAnchors } from './landmarkSites';
import { busyAnchorIds } from '../placeAnchors';

describe('landmark anchors', () => {
    it('stands one shared landmark per place kind, at its design home, with a plate anchor above it', () => {
        const anchors = landmarkAnchors([
            { id: 'canvas:launch', title: 'Launch', landmark: 'launch' },
            { id: 'tour', title: 'Presentation', landmark: 'launch' },
            { id: 'canvas:knowledge', title: 'Knowledge', landmark: 'knowledge' },
        ], 2);
        expect(anchors.map((anchor) => anchor.id)).toEqual(['landmark:knowledge', 'landmark:launch']);
        const launch = anchors.find((anchor) => anchor.kind === 'launch')!;
        expect(launch.rows.map((row) => row.id)).toEqual(['canvas:launch', 'tour']);
        expect(launch.position).toEqual([0, 0, LANDMARK_SITES.launch.home[1] * 2]);
        expect(launch.label).toEqual([0, LANDMARK_SITES.launch.labelY * 2, LANDMARK_SITES.launch.home[1] * 2]);
    });

    it('stands one plinth per creation, each next one stepped away from the plaza', () => {
        const anchors = landmarkAnchors([
            { id: 'object:a', title: 'Drone', landmark: 'model' },
            { id: 'object:b', title: 'Rover', landmark: 'model' },
            { id: 'object:c', title: 'Run', landmark: 'game' },
        ], 1);
        expect(anchors.map((anchor) => anchor.id)).toEqual(['landmark:model:object:a', 'landmark:model:object:b', 'landmark:game:object:c']);
        const [x, z] = LANDMARK_SITES.model.home;
        expect(anchors[0]!.position).toEqual([x, 0, z]);
        // The model plinths stand left of the plaza, so the second steps further left.
        expect(anchors[1]!.position).toEqual([x - PER_ROW_STEP, 0, z]);
        expect(anchors[2]!.position[0]).toBe(LANDMARK_SITES.game.home[0]);
    });

    it('resolves no anchor for rows another layer draws or rows without a landmark', () => {
        expect(landmarkAnchors([
            { id: 'canvas:chat', title: 'Chat', landmark: 'hq' },
            { id: 'canvas:app', title: 'App', landmark: 'app' },
            { id: 'object:s', title: 'Shop', landmark: 'site' },
            { id: 'dock:files', title: 'Files' },
        ])).toEqual([]);
        expect(isLandmarkKind('toString')).toBe(false);
        expect(isLandmarkKind(undefined)).toBe(false);
        expect(isLandmarkKind('gate')).toBe(true);
    });

    it('marks the anchors an agent is at by its focus', () => {
        const anchors = landmarkAnchors([
            { id: 'place:SOURCES', title: 'Sources', landmark: 'sources' },
            { id: 'place:DATA', title: 'Data', landmark: 'data' },
        ]);
        expect([...busyAnchorIds(anchors, [{ focus: 'place:SOURCES' }, {}])]).toEqual(['landmark:sources']);
        expect(busyAnchorIds(anchors, undefined).size).toBe(0);
    });

    it('gives every kind a home, a plate height above the ground, and unique homes', () => {
        const homes = new Set<string>();
        for (const kind of LANDMARK_KINDS) {
            const site = LANDMARK_SITES[kind];
            expect(site.labelY).toBeGreaterThan(0);
            homes.add(site.home.join(','));
        }
        expect(homes.size).toBe(LANDMARK_KINDS.length);
        expect(Object.keys(LANDMARK_SITES).sort()).toEqual([...LANDMARK_KINDS].sort());
    });
});
