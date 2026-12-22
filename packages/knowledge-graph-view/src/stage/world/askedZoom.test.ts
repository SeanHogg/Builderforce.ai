/** A question that flies the camera ("What am I missing?" → 66, mockup M:3222) flies once per ask, on the world camera only. */
import { describe, expect, it } from 'vitest';
import { askedZoomDue } from './useWorldRig';

describe('askedZoomDue', () => {
    it('flies once when the question is asked on the world camera', () => {
        const rig = {};
        expect(askedZoomDue(rig, 66, true)).toBe(66);
        expect(askedZoomDue(rig, 66, true)).toBeNull();
    });

    it('regression: an ask made before the world camera is up is not lost: it flies when the world arrives', () => {
        const rig = {};
        expect(askedZoomDue(rig, 66, false)).toBeNull();
        expect(askedZoomDue(rig, 66, true)).toBe(66);
    });

    it('regression: a remount while the question stays asked does not fly again (the flight is kept per rig)', () => {
        const rig = {};
        expect(askedZoomDue(rig, 66, true)).toBe(66);
        // A fresh hook on the same rig sees the same ask.
        expect(askedZoomDue(rig, 66, true)).toBeNull();
        // Another stage's rig is its own.
        expect(askedZoomDue({}, 66, true)).toBe(66);
    });

    it('asking again after another question flies again; a question with no flight never flies', () => {
        const rig = {};
        expect(askedZoomDue(rig, 66, true)).toBe(66);
        expect(askedZoomDue(rig, undefined, true)).toBeNull();
        expect(askedZoomDue(rig, 66, true)).toBe(66);
    });
});
