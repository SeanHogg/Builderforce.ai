import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameCost, IDLE_FRAME_MS, IdleFrames, MAX_IDLE_FRAME_MS } from './framePace';

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
afterEach(() => vi.useRealTimers());

/** A frame that keeps the page for `ms`: nothing else runs until it is over. */
function drawn(cost: FrameCost, ms: number) {
    cost.begin();
    const end = performance.now() + ms;
    const clock = vi.spyOn(performance, 'now').mockReturnValue(end);
    vi.advanceTimersByTime(0);
    clock.mockRestore();
}

describe('the pace of decorative frames', () => {
    it('is about 30 a second where a frame costs little', () => {
        const cost = new FrameCost(), invalidate = vi.fn();
        drawn(cost, 4);
        new IdleFrames(invalidate, cost).ask();
        vi.advanceTimersByTime(IDLE_FRAME_MS - 1);
        expect(invalidate).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(invalidate).toHaveBeenCalledTimes(1);
    });

    it('regression: where a frame is slow to draw, decoration leaves the page free for longer than it kept it', () => {
        const cost = new FrameCost(), invalidate = vi.fn();
        drawn(cost, 200);
        new IdleFrames(invalidate, cost).ask();
        vi.advanceTimersByTime(599);
        expect(invalidate).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(invalidate).toHaveBeenCalledTimes(1);
    });

    it('still moves on the slowest machine, and is quick again once frames are', () => {
        const cost = new FrameCost();
        drawn(cost, 5000);
        expect(cost.rest()).toBe(MAX_IDLE_FRAME_MS);
        drawn(cost, 5);
        expect(cost.rest()).toBe(15);
    });

    it('measures the stages that draw in one frame once, from the first of them', () => {
        const cost = new FrameCost();
        cost.begin();
        cost.begin();
        expect(vi.getTimerCount()).toBe(1);
    });

    it('regression: many decorations of one stage ask for one frame between them, at the earliest time asked', () => {
        const invalidate = vi.fn(), frames = new IdleFrames(invalidate, new FrameCost());
        frames.ask(500);
        frames.ask();
        frames.ask();
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(IDLE_FRAME_MS);
        expect(invalidate).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1000);
        expect(invalidate).toHaveBeenCalledTimes(1);
    });
});
