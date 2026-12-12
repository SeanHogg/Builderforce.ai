import { describe, expect, it, vi } from 'vitest';
import { startReviewOf, updateReviewOf } from './reviewRunAction';

describe('updateReviewOf', () => {
    it('starts the review of the open root with the plan auto-confirmed', () => {
        const start = vi.fn();
        updateReviewOf({ available: true, start }, 'root-1', [])!();
        expect(start).toHaveBeenCalledWith({ rootId: 'root-1' }, { autoConfirm: true });
    });

    it('is absent when the host cannot review', () => {
        expect(updateReviewOf({ available: false, start: vi.fn() }, 'root-1', [])).toBeUndefined();
    });

    it('is absent with no root open', () => {
        expect(updateReviewOf({ available: true, start: vi.fn() }, null, [])).toBeUndefined();
    });
});

describe('startReviewOf', () => {
    it('with no root, reviews the host\'s one place', () => {
        const start = vi.fn();
        startReviewOf({ available: true, start }, null, [{ id: 'only' }]);
        expect(start).toHaveBeenCalledWith({ target: 'only' }, { autoConfirm: true });
    });
});
