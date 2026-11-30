// @vitest-environment jsdom
/** The schedule store's trace lines: a report must show whether a radio click reached the handler and what the host answered. */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { RenderTraceContext } from '../../renderTrace';
import type { KnowledgeGraphSource, ReviewKeep, ReviewRunsPort } from '../../types';
import { ReviewCards } from './ReviewCards';
import { finishedRun, summaryOf } from './runFixture';

const W = L.surface.run.reviewCards;
const RUN = summaryOf(finishedRun({ id: 'r2', maintainability: 72, missing: 3 }));

function mount(runs: Partial<ReviewRunsPort>) {
    const lines: string[] = [];
    const trace = vi.fn((phase: string, detail?: string) => { lines.push(`${phase}: ${detail ?? ''}`); });
    render(
        <RenderTraceContext.Provider value={trace}>
            <ReviewCards labels={L} rootId="vscode:ws" runs={[RUN]} changed={[]} onOpenRun={() => undefined} source={{ runs } as unknown as KnowledgeGraphSource} />
        </RenderTraceContext.Provider>,
    );
    return lines;
}

describe('useReviewSchedule traces', () => {
    // regression: a radio that "did nothing" left no trace of whether the click reached the handler or what the host answered.
    it('regression: choosing a keep leaves a trace line', async () => {
        const runs = {
            getSchedule: vi.fn(async (_rootId: string) => ({ keep: 'ask' as ReviewKeep })),
            setSchedule: vi.fn(async (_rootId: string, _keep: ReviewKeep): Promise<void> => undefined),
        };
        const lines = mount(runs as unknown as ReviewRunsPort);
        fireEvent.click(await screen.findByRole('radio', { name: new RegExp(W.keepNight) }));
        await screen.findByText(W.keepSaved);
        expect(lines).toContain('review schedule: read start root=vscode:ws');
        expect(lines.some((l) => /^review schedule: read result keep=ask noRepository=false \d+ms$/.test(l))).toBe(true);
        expect(lines).toContain('review schedule: choose keep=night from=ask root=vscode:ws');
        await waitFor(() => expect(lines.some((l) => /^review schedule: save ok keep=night \d+ms$/.test(l))).toBe(true));
    });
});
