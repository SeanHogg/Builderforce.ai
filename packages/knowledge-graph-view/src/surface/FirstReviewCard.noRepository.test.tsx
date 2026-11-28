// @vitest-environment jsdom
/** The welcome card's "keep it current" choice when the root is in no git repository: "After every commit" is disabled. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { FirstReviewCard } from './FirstReviewCard';

const t = L.surface.run.firstReview;
const card = (noRepository: boolean) => render(
    <FirstReviewCard
        labels={L} name="proj" files={10} running={false} frac={0} phase={-1} hasEarlier={false} narrow={false}
        schedule={{ state: { status: 'ready', keep: 'ask', saved: false, readFailed: false, saveFailed: false, noRepository }, choose: vi.fn() }}
        onStart={() => undefined} onStop={() => undefined} onOpenLast={() => undefined}
    />,
);

describe('FirstReviewCard: no git repository', () => {
    it('disables the after-commit option only', () => {
        card(true);
        const options = screen.getByRole('combobox').querySelectorAll('option');
        const byLabel = (label: string) => Array.from(options).find((o) => o.textContent === label) as HTMLOptionElement;
        expect(byLabel(t.keepCommit).disabled).toBe(true);
        expect(byLabel(t.keepNight).disabled).toBe(false);
    });

    it('leaves it enabled with a repository', () => {
        card(false);
        const commit = Array.from(screen.getByRole('combobox').querySelectorAll('option')).find((o) => o.textContent === t.keepCommit) as HTMLOptionElement;
        expect(commit.disabled).toBe(false);
    });
});
