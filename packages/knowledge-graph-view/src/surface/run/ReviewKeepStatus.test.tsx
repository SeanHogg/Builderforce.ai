// @vitest-environment jsdom
/** The keep-it-current status: a choice either works or says exactly why not, when the next review is, and how the last one went. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L, fillTemplate } from '../../labels';
import type { KnowledgeGraphSource, ReviewKeep, ReviewRunsPort, ReviewScheduleRead } from '../../types';
import { ReviewCards } from './ReviewCards';
import { ReviewKeepCard } from './ReviewKeepCard';
import { keepStatusLines, timeOfDayText } from './reviewKeepStatusModel';
import { whenText } from './runModel';
import type { ReviewSchedule, ScheduleFacts } from './useReviewSchedule';

const W = L.surface.run.reviewCards;

const schedule = (keep: ReviewKeep, facts: ScheduleFacts = {}, over: { saved?: boolean; noRepository?: boolean } = {}): ReviewSchedule => ({
    state: { status: 'ready', keep, saved: over.saved ?? false, readFailed: false, saveFailed: false, noRepository: over.noRepository ?? false, ...facts },
    choose: vi.fn(),
});

describe('ReviewKeepCard: why the choice is not armed', () => {
    it.each([
        ['untrusted', W.keepBlockedUntrusted],
        ['no-repository', W.keepNoRepository],
        ['root-not-open', W.keepBlockedRootNotOpen],
        ['not-running', W.keepBlockedNotRunning],
    ] as const)('regression: the keep card shows why the choice is not armed (%s)', (blocked, words) => {
        render(<ReviewKeepCard labels={L} schedule={schedule('night', { armed: 'none', blocked }, { saved: true })} />);
        const line = screen.getByTestId('kg-keep-status-blocked');
        expect(line.textContent).toBe(words);
        expect(line.getAttribute('role')).toBe('status');
        // Saved stays as the brief confirmation, beside the reason.
        expect(screen.getByText(W.keepSaved)).toBeTruthy();
    });

    it('shows no blocked line for a working choice', () => {
        render(<ReviewKeepCard labels={L} schedule={schedule('night', { armed: 'night', nextAt: new Date(2026, 0, 11, 2, 0, 0).getTime() })} />);
        expect(screen.queryByTestId('kg-keep-status-blocked')).toBeNull();
    });

    it('regression: a save in an untrusted workspace is told on the card, from the save\'s own answer', async () => {
        const answer: ReviewScheduleRead = { keep: 'commit', armed: 'none', blocked: 'untrusted' };
        const runs = {
            getSchedule: vi.fn(async () => ({ keep: 'ask' as ReviewKeep, armed: 'none' as const })),
            setSchedule: vi.fn(async () => answer),
        } as unknown as ReviewRunsPort;
        render(<ReviewCards labels={L} rootId="vscode:ws" runs={[]} changed={[]} onOpenRun={() => undefined} source={{ runs } as unknown as KnowledgeGraphSource} />);
        fireEvent.click(await screen.findByRole('radio', { name: new RegExp(W.keepCommit) }));
        expect(await screen.findByText(W.keepBlockedUntrusted)).toBeTruthy();
        expect(await screen.findByText(W.keepSaved)).toBeTruthy();
        expect(runs.getSchedule).toHaveBeenCalledTimes(1); // the save's answer was used, not a second read
    });

    it('a host that answers nothing to a save is asked again, so "Saved" never stands in for "armed"', async () => {
        const runs = {
            getSchedule: vi.fn()
                .mockResolvedValueOnce({ keep: 'ask' })
                .mockResolvedValue({ keep: 'night', armed: 'none', blocked: 'root-not-open' }),
            setSchedule: vi.fn(async () => undefined),
        } as unknown as ReviewRunsPort;
        render(<ReviewCards labels={L} rootId="vscode:ws" runs={[]} changed={[]} onOpenRun={() => undefined} source={{ runs } as unknown as KnowledgeGraphSource} />);
        fireEvent.click(await screen.findByRole('radio', { name: new RegExp(W.keepNight) }));
        expect(await screen.findByText(W.keepBlockedRootNotOpen)).toBeTruthy();
    });
});

describe('ReviewKeepCard: when the next review runs and how the last one went', () => {
    it('regression: the keep card shows the next nightly time', () => {
        const nextAt = new Date(2026, 0, 11, 2, 0, 0).getTime();
        render(<ReviewKeepCard labels={L} schedule={schedule('night', { armed: 'night', nextAt })} />);
        expect(screen.getByTestId('kg-keep-status-next').textContent).toBe(fillTemplate(W.keepNextNight, { time: timeOfDayText(nextAt) }));
        expect(screen.getByTestId('kg-keep-status-next').textContent).toContain('02');
    });

    it('says a commit choice reviews after the next commit', () => {
        render(<ReviewKeepCard labels={L} schedule={schedule('commit', { armed: 'commit' })} />);
        expect(screen.getByTestId('kg-keep-status-next').textContent).toBe(W.keepNextCommit);
    });

    it('shows neither when ask arms nothing', () => {
        render(<ReviewKeepCard labels={L} schedule={schedule('ask', { armed: 'none' })} />);
        expect(screen.queryByTestId('kg-keep-status')).toBeNull();
    });

    it.each([
        [{ outcome: 'started', runOutcome: 'done' }, W.keepOutcomeDone],
        [{ outcome: 'started', runOutcome: 'stopped' }, W.keepOutcomeStopped],
        [{ outcome: 'started', runOutcome: 'failed' }, W.keepOutcomeFailed],
        [{ outcome: 'started' }, W.keepOutcomeStarted],
        [{ outcome: 'skipped-no-files' }, W.keepOutcomeNoFiles],
        [{ outcome: 'skipped-unchanged' }, W.keepOutcomeUnchanged],
        [{ outcome: 'skipped-late' }, W.keepOutcomeLate],
        [{ outcome: 'skipped-reviewing' }, W.keepOutcomeReviewing],
    ] as const)('words the last automatic review: %j', (what, words) => {
        const at = new Date(2026, 0, 10, 14, 30, 0).getTime();
        render(<ReviewKeepCard labels={L} schedule={schedule('commit', { armed: 'commit', last: { at, kind: 'commit', ...what } })} />);
        expect(screen.getByTestId('kg-keep-status-last').textContent).toBe(fillTemplate(W.keepLast, { when: whenText(at), outcome: words }));
    });
});

describe('keepStatusLines', () => {
    it('an older host (just keep and noRepository) still gets its no-repository line, and nothing else', () => {
        expect(keepStatusLines(L, { noRepository: true })).toEqual({ blocked: W.keepNoRepository });
        expect(keepStatusLines(L, {})).toEqual({});
    });

    it('a blocked choice shows no next time, even when the host also sent one', () => {
        expect(keepStatusLines(L, { blocked: 'untrusted', armed: 'night', nextAt: 1 })).toEqual({ blocked: W.keepBlockedUntrusted });
    });
});

describe('the status line is one component for both cards', () => {
    it('the Review tab card renders it in the keep section', async () => {
        const runs = { getSchedule: vi.fn(async () => ({ keep: 'night' as ReviewKeep, armed: 'night' as const, nextAt: 1_700_000_000_000 })), setSchedule: vi.fn() } as unknown as ReviewRunsPort;
        render(<ReviewCards labels={L} rootId="vscode:ws" runs={[]} changed={[]} onOpenRun={() => undefined} source={{ runs } as unknown as KnowledgeGraphSource} />);
        const card = await screen.findByTestId('kg-review-keep');
        await waitFor(() => expect(within(card).getByTestId('kg-keep-status-next')).toBeTruthy());
    });
});
