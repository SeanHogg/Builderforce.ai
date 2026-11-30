// @vitest-environment jsdom
/** The welcome card's select shows the SAME blocked line the Review tab's keep card does (one component, `ReviewKeepStatus`). */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import type { ReviewSchedule, ScheduleFacts } from './run/useReviewSchedule';
import { FirstReviewCard } from './FirstReviewCard';

const W = L.surface.run.reviewCards;
const card = (facts: ScheduleFacts, keep: 'ask' | 'night' | 'commit' = 'night') => {
    const schedule: ReviewSchedule = { state: { status: 'ready', keep, saved: false, readFailed: false, saveFailed: false, noRepository: false, ...facts }, choose: vi.fn() };
    return render(
        <FirstReviewCard
            labels={L} name="proj" files={10} running={false} frac={0} phase={-1} hasEarlier={false} narrow={false} schedule={schedule}
            onStart={() => undefined} onStop={() => undefined} onOpenLast={() => undefined}
        />,
    );
};

describe('FirstReviewCard: the shared keep status', () => {
    it.each([
        ['untrusted', W.keepBlockedUntrusted],
        ['no-repository', W.keepNoRepository],
        ['root-not-open', W.keepBlockedRootNotOpen],
        ['not-running', W.keepBlockedNotRunning],
    ] as const)('shows why the choice is not armed (%s), as the keep card words it', (blocked, words) => {
        card({ armed: 'none', blocked });
        const line = screen.getByTestId('kg-first-keep-status-blocked');
        expect(line.textContent).toBe(words);
        expect(line.getAttribute('role')).toBe('status');
    });

    it('shows only the blocked line: the next time and the last review stay on the Review tab', () => {
        card({ armed: 'night', nextAt: new Date(2026, 0, 11, 2, 0, 0).getTime(), last: { at: 1, kind: 'night', outcome: 'skipped-late' } });
        expect(screen.queryByTestId('kg-first-keep-status')).toBeNull();
    });

    it('disables the after-commit option when the host says no-repository', () => {
        card({ armed: 'none', blocked: 'no-repository' }, 'ask');
        const commit = Array.from(screen.getByRole('combobox').querySelectorAll('option')).find((o) => o.textContent === L.surface.run.firstReview.keepCommit) as HTMLOptionElement;
        expect(commit.disabled).toBe(true);
    });

    it('shows nothing for a working choice', () => {
        card({ armed: 'night' });
        expect(screen.queryByTestId('kg-first-keep-status-blocked')).toBeNull();
    });
});
