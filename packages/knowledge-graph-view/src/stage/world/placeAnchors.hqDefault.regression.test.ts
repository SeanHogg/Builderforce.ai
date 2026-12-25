/**
 * regression: with no room given, the HQ caption pinned at the table-only canvas room's 4.2 m wall height
 * (`defaultCanvasRoomDesign`), floating above the mockup's open stand-up HQ. The default is now the HQ the World draws
 * with no design (`hqDesignOf(undefined)`: the furnished stand-up room, 2.4 m walls).
 */
import { describe, expect, it } from 'vitest';
import { HQ_BASE, HQ_CAPTION_RISE, hqCaptionAt, hqDesignOf } from './hq/hqLayout';
import { placeAnchors } from './placeAnchors';

describe('the HQ anchor with no room given', () => {
    it('regression: a no-room anchor\'s HQ caption sits over the 2.4 m stand-up room the World draws', () => {
        const [hq] = placeAnchors([{ id: 'canvas:chat', title: 'Chat', landmark: 'hq' }], 1);
        const room = hqDesignOf(undefined);
        expect(room.wall.height).toBe(2.4);
        expect(hq!.label).toEqual(hqCaptionAt(room));
        expect(hq!.label[1]).toBeCloseTo(HQ_BASE + 2.4 + HQ_CAPTION_RISE, 9);
        expect(hq!.label[2]).toBe(-room.floor.depth / 2);
    });
});
