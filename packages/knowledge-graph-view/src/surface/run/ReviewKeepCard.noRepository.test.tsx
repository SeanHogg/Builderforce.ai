// @vitest-environment jsdom
/** The Keep-it-current card when the root is in no git repository: it says so, and "After every commit" cannot be chosen. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { ReviewKeepCard } from './ReviewKeepCard';
import type { ReviewSchedule } from './useReviewSchedule';

const W = L.surface.run.reviewCards;
const schedule = (noRepository: boolean): ReviewSchedule => ({
    state: { status: 'ready', keep: 'ask', saved: false, readFailed: false, saveFailed: false, noRepository },
    choose: vi.fn(),
});

describe('ReviewKeepCard: no git repository', () => {
    it('shows the line and disables the after-commit option', () => {
        render(<ReviewKeepCard labels={L} schedule={schedule(true)} />);
        expect(screen.getByText(W.keepNoRepository)).toBeTruthy();
        expect((screen.getByRole('radio', { name: new RegExp(W.keepCommit) }) as HTMLInputElement).disabled).toBe(true);
        expect((screen.getByRole('radio', { name: new RegExp(W.keepNight) }) as HTMLInputElement).disabled).toBe(false);
    });

    it('shows neither with a repository', () => {
        render(<ReviewKeepCard labels={L} schedule={schedule(false)} />);
        expect(screen.queryByText(W.keepNoRepository)).toBeNull();
        expect((screen.getByRole('radio', { name: new RegExp(W.keepCommit) }) as HTMLInputElement).disabled).toBe(false);
    });
});
