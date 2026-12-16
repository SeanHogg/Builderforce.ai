import { describe, expect, it, vi } from 'vitest';
import { frameFailures, onFrameDrawn, onFrameFailure } from './frameFailure';

describe('a frame that threw', () => {
    it('regression: a stage with a host reports to it and stops drawing (the host swaps in its fallback)', () => {
        const state = frameFailures();
        const report = vi.fn(), host = vi.fn();
        onFrameFailure(state, new Error('Invalid camera scale: 0'), report, host);
        expect(state.failed).toBe(true);
        expect(host).toHaveBeenCalledWith(expect.objectContaining({ message: 'Invalid camera scale: 0' }));
    });

    it('regression: a stage with no host (the empty lot) reports the failure instead of going blank silently, and keeps drawing', () => {
        const state = frameFailures();
        const report = vi.fn();
        onFrameFailure(state, 'boom', report);
        expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }));
        expect(state.failed).toBe(false);
    });

    it('regression: the same failure every frame is reported once, and again after a frame draws', () => {
        const state = frameFailures();
        const report = vi.fn();
        onFrameFailure(state, new Error('same'), report);
        onFrameFailure(state, new Error('same'), report);
        expect(report).toHaveBeenCalledTimes(1);
        onFrameDrawn(state);
        onFrameFailure(state, new Error('same'), report);
        expect(report).toHaveBeenCalledTimes(2);
    });
});
