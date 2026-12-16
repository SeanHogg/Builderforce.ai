import { describe, expect, it } from 'vitest';
import { isOffStage, pinAsk } from './askPinning';

const stage = { width: 800, height: 600 };
const card = { width: 236, height: 60 };

describe('ask edge pinning', () => {
    it('pins to the edge the agent lies beyond, with the arrow pointing at it', () => {
        expect(pinAsk({ x: 1200, y: 300, ok: true }, card, stage)).toEqual({ pin: 'right', x: 800 - 8 - 8 - 118, y: 330, arrow: 30 });
        expect(pinAsk({ x: -300, y: 100, ok: true }, card, stage)).toMatchObject({ pin: 'left', x: 8 + 8 + 118 });
        expect(pinAsk({ x: 400, y: -500, ok: true }, card, stage)).toEqual({ pin: 'top', x: 400, y: 8 + 8 + 60, arrow: 118 });
        expect(pinAsk({ x: 400, y: 1400, ok: true }, card, stage)).toMatchObject({ pin: 'bottom', y: 600 - 8 - 8 });
    });

    it('slides along the edge toward the agent but never past a corner, and keeps the arrow inside the card', () => {
        const pinned = pinAsk({ x: 790, y: -900, ok: true }, card, stage);
        expect(pinned.pin).toBe('top');
        expect(pinned.x).toBe(800 - 8 - 118);
        expect(pinned.arrow).toBe(card.width - 14);
    });

    it('mirrors a point behind the camera to the opposite edge', () => {
        expect(pinAsk({ x: 400, y: 0, ok: false }, card, stage).pin).toBe('bottom');
    });

    it('treats an agent as off the stage when its head or feet leave it or it is behind the camera', () => {
        expect(isOffStage({ x: 400, y: 300, ok: true }, 340, stage)).toBe(false);
        expect(isOffStage({ x: 900, y: 300, ok: true }, 340, stage)).toBe(true);
        expect(isOffStage({ x: 400, y: 700, ok: true }, 760, stage)).toBe(true);
        expect(isOffStage({ x: 400, y: -80, ok: true }, -20, stage)).toBe(true);
        expect(isOffStage({ x: 400, y: 300, ok: false }, 340, stage)).toBe(true);
    });

    it('regression: an off-screen ask card pins to the stage edge instead of hiding with its plate', () => {
        const at = { x: -50, y: 280, ok: true };
        expect(isOffStage(at, 330, stage)).toBe(true);
        const pinned = pinAsk(at, card, stage);
        expect(pinned.pin).toBe('left');
        expect(pinned.x - card.width / 2).toBeGreaterThanOrEqual(0);
        expect(pinned.y).toBeLessThanOrEqual(stage.height);
    });
});
