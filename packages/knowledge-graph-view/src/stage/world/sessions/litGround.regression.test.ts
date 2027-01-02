/** regression: the shore of the lit ground is worked out once, however often the ground is drawn. */
import { expect, it, vi } from 'vitest';
import { Ribbons, type Tone } from '../field/ribbons';
import { coastRing } from '../terrain/coastline';
import { drawLitGround } from './litGround';
import { sessionObstacles } from './sessionGround';

vi.mock('../terrain/coastline', async (original) => {
    const real = await original<typeof import('../terrain/coastline')>();
    return { ...real, coastRing: vi.fn(real.coastRing) };
});

const SHORE = 0.3, tone = (n: number): Tone => [n, 0, 0, 1];
const tones = { open: tone(0.1), grid: tone(0.2), shore: tone(SHORE), taken: tone(0.4), hatch: tone(0.5), edge: tone(0.6) };
/** The shore's corners in one drawing, with a session standing at `x`. */
function shoreWith(x: number): number[] {
    const ribbons = new Ribbons();
    drawLitGround(ribbons, sessionObstacles([{ id: 'a', title: 'A', area: { x, y: 0, w: 14, h: 10 } }]), tones, 0.03);
    return ribbons.positions.filter((_, i) => ribbons.tones[Math.floor(i / 3) * 4] === SHORE);
}

it('regression: the shore is worked out for the first drawing only, and the next ones show the same', () => {
    const first = shoreWith(70);
    expect(first.length).toBeGreaterThan(0);
    expect(shoreWith(40)).toEqual(first);
    expect(coastRing).toHaveBeenCalledTimes(1);
});
