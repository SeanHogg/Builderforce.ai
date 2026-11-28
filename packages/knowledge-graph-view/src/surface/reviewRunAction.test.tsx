// @vitest-environment jsdom
/** The Run button: its label and style for each state, what it starts (no confirm step; Update reads only the changed files) and Stop. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import type { KnowledgeGraphSource } from '../types';
import type { ReviewRun, ReviewState } from '../useReviewRun';
import { ReviewRunButton } from './ReviewRunButton';
import { reviewRequestOf, runActionOf } from './reviewRunAction';
import { syncPill } from './syncPill';

const r = L.surface.run.review;

describe('runActionOf: the label for each state', () => {
    const act = (over: Partial<Parameters<typeof runActionOf>[0]> = {}) => runActionOf({ labels: L, busy: false, reviewed: false, changed: 0, ...over });
    it('never reviewed: "Review this project", primary', () => expect(act()).toMatchObject({ kind: 'first', label: 'Review this project', primary: true, force: false }));
    it('files changed: "Update review", primary, changed files only', () => expect(act({ reviewed: true, changed: 2 })).toMatchObject({ kind: 'update', label: 'Update review', primary: true, force: false }));
    it('reviewed and current: "Review again", reads everything', () => expect(act({ reviewed: true })).toMatchObject({ kind: 'again', label: 'Review again', primary: false, force: true }));
    it('running: "Stop"', () => expect(act({ busy: true, reviewed: true, changed: 2 })).toMatchObject({ kind: 'stop', label: 'Stop', primary: false }));
});

describe('reviewRequestOf', () => {
    it('names the root, or the host\'s one target, or its picker; force and history only when chosen', () => {
        expect(reviewRequestOf('a')).toEqual({ rootId: 'a' });
        expect(reviewRequestOf(null, { targets: [{ id: 't' }] })).toEqual({ target: 't' });
        expect(reviewRequestOf(null)).toEqual({ pick: true });
        expect(reviewRequestOf('a', { force: true, history: false })).toEqual({ rootId: 'a', force: true, history: false });
    });
});

describe('ReviewRunButton', () => {
    const machine = (state: ReviewState = { status: 'idle' }): ReviewRun => ({ state, available: true, start: vi.fn(), answer: vi.fn(), rereviewAll: vi.fn(), stop: vi.fn(), forceStop: vi.fn(), dismiss: vi.fn() });
    const mount = (review: ReviewRun, over: { reviewed?: boolean; changed?: number } = {}) => {
        const pill = syncPill({ labels: L, review: review.state, stale: false, refreshFailed: false, sync: null });
        render(<ReviewRunButton targets={[]} labels={L} review={review} pill={pill} rootId="proj" reviewed={over.reviewed ?? false} changed={over.changed ?? 0} run={null} source={{} as KnowledgeGraphSource} />);
        return screen.getByTestId('kg-run-button');
    };

    it('starts a first review with the plan answered yes', () => {
        const review = machine();
        fireEvent.click(mount(review));
        expect(review.start).toHaveBeenCalledWith({ rootId: 'proj' }, { autoConfirm: true });
    });

    it('Update review reads the changed files only; Review again reads everything', () => {
        const update = machine();
        fireEvent.click(mount(update, { reviewed: true, changed: 3 }));
        expect(update.start).toHaveBeenCalledWith({ rootId: 'proj' }, { autoConfirm: true });
        document.body.innerHTML = '';
        const again = machine();
        fireEvent.click(mount(again, { reviewed: true }));
        expect(again.start).toHaveBeenCalledWith({ rootId: 'proj', force: true }, { autoConfirm: true });
    });

    it('reads Stop while a review runs, and stops it', () => {
        const review = machine({ status: 'running' });
        const button = mount(review, { reviewed: true });
        expect(button.textContent).toBe(r.runStop);
        fireEvent.click(button);
        expect(review.stop).toHaveBeenCalled();
    });

    it('is absent where the host cannot review', () => {
        const review = { ...machine(), available: false };
        const pill = syncPill({ labels: L, review: review.state, stale: false, refreshFailed: false, sync: null });
        render(<ReviewRunButton targets={[]} labels={L} review={review} pill={pill} rootId="proj" reviewed={false} changed={0} run={null} source={{} as KnowledgeGraphSource} />);
        expect(screen.queryByTestId('kg-run-button')).toBeNull();
    });
});
