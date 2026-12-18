import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { BOARD_CAPTION_Y, BOARD_CAPTION_Z, boardPad } from './board/boardLayout';
import { hqCaptionAt } from './hq/hqLayout';
import { KIOSK, kioskSlots } from './kiosk/kioskLayout';
import { LANDMARK_SITES, gateAnchor, landmarkAnchors } from './landmarks/landmarkSites';
import { busyPlaceIds, isLandmarkAnchor, placeAnchors } from './placeAnchors';

const ROOM = { floor: { depth: 10 }, wall: { height: 4 } };

const places: AgentWorldRow[] = [
    { id: 'canvas:chat', title: 'Chat', landmark: 'hq' },
    { id: 'canvas:room', title: 'Room design', landmark: 'hq' },
    { id: 'canvas:graph', title: 'Board', landmark: 'board' },
    { id: 'object:note', title: 'Note', landmark: 'card' },
    { id: 'canvas:app', title: 'App', landmark: 'app' },
    { id: 'canvas:terminal', title: 'Terminal', landmark: 'terminal' },
    { id: 'canvas:launch', title: 'Launch', landmark: 'launch' },
    { id: 'site:gate', title: 'Gate', landmark: 'gate' },
    { id: 'object:shop', title: 'Shop', landmark: 'site' },
];

describe('every place object\'s anchor', () => {
    it('anchors the landmarks first, then the HQ room, the board\'s pad and each kiosk, in world units', () => {
        const anchors = placeAnchors(places, 2, ROOM);
        expect(anchors.map((a) => a.id)).toEqual(['landmark:gate', 'landmark:launch', 'hq', 'board', 'kiosk:canvas:app', 'kiosk:canvas:terminal']);
        expect(anchors.slice(0, 2)).toEqual(landmarkAnchors(places, 2));
        expect(anchors.filter(isLandmarkAnchor).map((a) => a.kind)).toEqual(['gate', 'launch']);
        const hq = anchors.find((a) => a.id === 'hq')!;
        expect(hq.rows.map((r) => r.id)).toEqual(['canvas:chat', 'canvas:room']);
        expect(hq.label).toEqual(hqCaptionAt(ROOM).map((v) => v * 2));
        const board = anchors.find((a) => a.id === 'board')!;
        const pad = boardPad(1)!;
        expect(board.position).toEqual([pad.x * 2, 0, pad.z * 2]);
        expect(board.label).toEqual([0, BOARD_CAPTION_Y * 2, BOARD_CAPTION_Z * 2]);
        const [first, second] = kioskSlots(2);
        const app = anchors.find((a) => a.id === 'kiosk:canvas:app')!;
        expect(app.kind).toBe('app');
        expect(app.position).toEqual([first!.x * 2, 0, first!.z * 2]);
        expect(app.label).toEqual([first!.x * 2, KIOSK.captionY * 2, first!.z * 2]);
        expect(anchors.find((a) => a.id === 'kiosk:canvas:terminal')!.position).toEqual([second!.x * 2, 0, second!.z * 2]);
    });

    it('anchors no HQ or board without their rows, and a kiosk whose row names no landmark has a null kind', () => {
        const anchors = placeAnchors([{ id: 'canvas:graphless', title: 'Somewhere' }], 1, ROOM);
        expect(anchors.map((a) => [a.id, a.group, a.kind])).toEqual([['kiosk:canvas:graphless', 'kiosk', null]]);
        expect(placeAnchors([], 1, ROOM)).toEqual([]);
    });

    it('regression: the city gate\'s anchor carries its facing and its road\'s reach to the plaza centre (mockup units); others carry none', () => {
        const [gate, launch] = landmarkAnchors(places, 2);
        const [x, z] = LANDMARK_SITES.gate.home;
        expect(gate!.kind).toBe('gate');
        expect(gate!.yaw).toBeCloseTo(Math.atan2(x, z));
        expect(gate!.reach).toBeCloseTo(Math.hypot(x, z));
        expect(launch!.yaw).toBeUndefined();
        expect(launch!.reach).toBeUndefined();
        const all = placeAnchors(places, 2, ROOM);
        expect(gateAnchor(all, 2)).toBe(all[0]);
    });

    it('regression: busy comes from ONE source, the agents on the stage, so a landmark\'s halo and its plate agree', () => {
        const all = placeAnchors(places, 1, ROOM);
        const landmarks = all.filter(isLandmarkAnchor);
        const activity = {
            agents: [
                { id: 'a', role: 'Builder', focus: 'canvas:launch' },
                { id: 'b', role: 'Tester', focus: 'canvas:terminal' },
                // An agent of a hidden chat is not drawn, so it is at no place.
                { id: 'c', role: 'Writer', focus: 'canvas:chat', chatId: 'chat:hidden' },
            ],
            hiddenChats: new Set(['chat:hidden']),
        };
        const plates = busyPlaceIds(all, activity);
        expect([...plates].sort()).toEqual(['kiosk:canvas:terminal', 'landmark:launch']);
        // The landmark layer asks over its own anchors and gets the same answer for each of them.
        const halos = busyPlaceIds(landmarks, activity);
        for (const anchor of landmarks) expect(halos.has(anchor.id), anchor.id).toBe(plates.has(anchor.id));
        expect(busyPlaceIds(all, null).size).toBe(0);
        expect(busyPlaceIds(all, { ...activity, hiddenChats: new Set<string>() }).has('hq')).toBe(true);
    });
});
