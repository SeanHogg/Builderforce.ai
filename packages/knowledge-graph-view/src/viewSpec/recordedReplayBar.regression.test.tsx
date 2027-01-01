// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { RecordedReplayBar } from './RecordedReplayBar';
import type { RecordedRange } from './recordedReplay';

afterEach(cleanup);

const bar = (more: Partial<RecordedRange>, retry = vi.fn()) => {
    const reading: RecordedRange = { moments: [], totals: [], partial: false, loading: false, failed: false, ...more };
    return <RecordedReplayBar copy={copy} source={{ read: () => reading, retry }} period={{ id: 'today', range: { from: 0, to: 3_600_000 } }} reading={reading} at={0} onHold={vi.fn()} />;
};
const retryButton = () => screen.queryByRole('button', { name: copy.replayRetry });

it('regression: Try again keeps the focus while it reads, and hands it to the slider once it is not needed', () => {
    const retry = vi.fn();
    const { rerender } = render(bar({ failed: true }, retry));
    retryButton()!.focus();
    fireEvent.click(retryButton()!);
    expect(retry).toHaveBeenCalledTimes(1);
    rerender(bar({ loading: true }, retry));
    expect(document.activeElement).toBe(retryButton());
    expect(retryButton()!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(retryButton()!);
    expect(retry).toHaveBeenCalledTimes(1);
    rerender(bar({}, retry));
    expect(retryButton()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('slider', { name: copy.replayTime }));
});

it('a retry that fails again can be pressed again', () => {
    const { rerender } = render(bar({ failed: true }));
    rerender(bar({ loading: true }));
    rerender(bar({ failed: true }));
    expect(retryButton()!.getAttribute('aria-disabled')).toBeNull();
});
