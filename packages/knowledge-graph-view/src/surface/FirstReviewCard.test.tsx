// @vitest-environment jsdom
/** The first-run welcome card: it shows only for a project never reviewed (never over one that has a review), the history checkbox reaches the request, and it can be put away only with an earlier review. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import type { KnowledgeGraphSource, ReviewRunSummary } from '../types';
import type { KnowledgeGraphState } from '../useKnowledgeGraph';
import type { ReviewRun, ReviewState } from '../useReviewRun';
import { FirstReview } from './FirstReview';
import { FirstReviewCard } from './FirstReviewCard';
import { firstReviewShown, phaseAt } from './firstReviewModel';

const t = L.surface.run.firstReview;
const base = { available: true, hasGraph: false, loadStatus: 'empty', lastReviewedAt: undefined, review: 'idle' as ReviewState['status'], dismissed: false };

describe('firstReviewShown', () => {
    it('shows for a project never reviewed, with nothing drawn', () => {
        expect(firstReviewShown(base)).toBe(true);
        expect(firstReviewShown({ ...base, loadStatus: 'not-here' })).toBe(true);
    });
    it('never covers a project that already has a review, or a graph on screen', () => {
        expect(firstReviewShown({ ...base, lastReviewedAt: '2026-01-01T10:00:00Z' })).toBe(false);
        expect(firstReviewShown({ ...base, lastReviewedAt: '2026-01-01T10:00:00Z', review: 'running' })).toBe(false);
        expect(firstReviewShown({ ...base, hasGraph: true, loadStatus: 'ready' })).toBe(false);
        expect(firstReviewShown({ ...base, loadStatus: 'ready' })).toBe(false);
    });
    it('shows while the first review runs, and not where the host cannot review or the person put it away', () => {
        expect(firstReviewShown({ ...base, loadStatus: 'ready', review: 'running' })).toBe(true);
        expect(firstReviewShown({ ...base, available: false })).toBe(false);
        expect(firstReviewShown({ ...base, dismissed: true })).toBe(false);
    });
    it('follows the phase in hand through the listed phases', () => {
        expect(phaseAt(undefined)).toBe(-1);
        expect(phaseAt('extract')).toBe(1);
        expect(phaseAt('mapped')).toBe(1);
        expect(phaseAt('write')).toBe(4);
    });
});

describe('FirstReviewCard', () => {
    const card = (over: Partial<Parameters<typeof FirstReviewCard>[0]> = {}) => {
        const p = { labels: L, name: 'starter', running: false, phase: -1, hasEarlier: false, narrow: false, onStart: vi.fn(), onStop: vi.fn(), onOpenLast: vi.fn(), ...over };
        render(<FirstReviewCard {...p} />);
        return p;
    };

    it('says what a review is, names the project and asks the live view\'s first three questions', () => {
        card({ files: 19 });
        expect(screen.getByText(t.title)).toBeTruthy();
        expect(screen.getByTestId('kg-first-name').textContent).toBe('starter');
        expect(screen.getByText('19 files')).toBeTruthy();
        const will = screen.getByTestId('kg-first-will');
        for (const q of ['where', 'wrong', 'untested'] as const) expect(will.textContent).toContain(L.surface.questions[q]);
    });

    it('sends the history choice with the start', () => {
        const p = card();
        fireEvent.click(screen.getByTestId('kg-first-go'));
        expect(p.onStart).toHaveBeenLastCalledWith(true);
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByTestId('kg-first-go'));
        expect(p.onStart).toHaveBeenLastCalledWith(false);
    });

    it('can be put away only with an earlier review: a close button, Escape and "Open the last review"', () => {
        card();
        expect(screen.queryByText(t.openLast)).toBeNull();
        expect(screen.queryByLabelText(t.close)).toBeNull();
    });

    it('with an earlier review, the close button, Escape and "Open the last review" all put it away', () => {
        const p = card({ hasEarlier: true });
        fireEvent.click(screen.getByLabelText(t.close));
        fireEvent.click(screen.getByText(t.openLast));
        fireEvent.keyDown(screen.getByTestId('kg-first-review'), { key: 'Escape' });
        expect(p.onOpenLast).toHaveBeenCalledTimes(3);
    });

    it('while the first review runs shows a progress bar, the phase list and Stop', () => {
        const p = card({ running: true, frac: 0.4, phase: 1 });
        expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
        expect(screen.getByTestId('kg-first-phases').textContent).toContain(L.phases.extract);
        fireEvent.click(screen.getByText(t.stop));
        expect(p.onStop).toHaveBeenCalled();
    });

    it('binds "keep it current" to the host\'s schedule when the port has it', () => {
        const choose = vi.fn();
        card({ schedule: { state: { status: 'ready', keep: 'ask', saved: false, readFailed: false, saveFailed: false, noRepository: false }, choose } });
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'night' } });
        expect(choose).toHaveBeenCalledWith('night');
    });
});

describe('FirstReview: the history choice reaches the review request', () => {
    const machine = (): ReviewRun => ({ state: { status: 'idle' }, available: true, start: vi.fn(), answer: vi.fn(), rereviewAll: vi.fn(), stop: vi.fn(), forceStop: vi.fn(), dismiss: vi.fn() });
    const mount = (review: ReviewRun, over: { lastReviewedAt?: string; hasGraph?: boolean; history?: readonly ReviewRunSummary[] } = {}) => {
        const kg = { status: 'empty', rootId: null, scopes: [], review } as unknown as KnowledgeGraphState;
        render(<FirstReview kg={kg} source={{} as KnowledgeGraphSource} labels={L} targets={[{ id: 'ws', kind: 'workspace', title: 'starter' }]} hasGraph={over.hasGraph ?? false} lastReviewedAt={over.lastReviewedAt} sync={null} run={null} history={over.history ?? []} narrow={false} />);
    };

    it('starts the host\'s one place to review with history off when the box is unticked', () => {
        const review = machine();
        mount(review);
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByTestId('kg-first-go'));
        expect(review.start).toHaveBeenCalledWith({ target: 'ws', history: false }, { autoConfirm: true });
    });

    it('renders nothing for a project that already has a review', () => {
        mount(machine(), { lastReviewedAt: '2026-01-01T10:00:00Z' });
        expect(screen.queryByTestId('kg-first-review')).toBeNull();
    });
});
