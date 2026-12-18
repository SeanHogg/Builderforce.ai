import { describe, expect, it } from 'vitest';
import { DRAWER_STRIP_PX, keepOnStage, stageX } from './keepOnStage';

/**
 * regression: a place's plate projected near the stage's left edge ("Launch", "Presentation") and the site sign's gate card were
 * clamped to the canvas edge itself, under the World drawer's collapsed chevron strip that overlays it — "Launch" read "unch".
 * Every sign now keeps clear of that strip.
 */
describe('stageX — a sign kept on the visible stage', () => {
    it('regression: a sign anchored at or past the left edge stops clear of the drawer strip', () => {
        // A 100px sign: half 50 + the 8px margin.
        expect(stageX(-40, 58, 800, { left: DRAWER_STRIP_PX })).toBe(DRAWER_STRIP_PX + 58);
        expect(stageX(5, 58, 800, { left: DRAWER_STRIP_PX }) - 58).toBeGreaterThanOrEqual(DRAWER_STRIP_PX);
    });

    it('leaves a sign already clear of both edges where it is, and keeps the zoom rail clear on the right', () => {
        expect(stageX(400, 58, 800, { left: DRAWER_STRIP_PX })).toBe(400);
        expect(stageX(790, 58, 800, { left: DRAWER_STRIP_PX })).toBe(800 - 58 - 60);
    });

    it('keeps the left edge when the stage is too narrow for both insets', () => {
        expect(stageX(10, 58, 120, { left: DRAWER_STRIP_PX })).toBe(DRAWER_STRIP_PX + 58);
    });

    it('with no inset given, clamps to the canvas edge as before', () => {
        expect(stageX(5, 58, 800)).toBe(58);
    });

    it('regression: keepOnStage places a left-edge plate and the site sign clear of the drawer strip', () => {
        const plate = keepOnStage({ x: 0, y: 200, ok: true }, { width: 90, height: 30 }, 800, [], { left: DRAWER_STRIP_PX });
        expect(plate!.x - 45).toBeGreaterThanOrEqual(DRAWER_STRIP_PX);
        const sign = keepOnStage({ x: -300, y: 300, ok: true }, { width: 292, height: 80 }, 800, [], { left: DRAWER_STRIP_PX, bottom: 600 });
        expect(sign!.x - 146).toBeGreaterThanOrEqual(DRAWER_STRIP_PX);
    });
});
