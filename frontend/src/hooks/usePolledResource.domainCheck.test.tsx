import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { usePolledResource } from './usePolledResource';
import { DOMAIN_CHECK_POLL } from '@/lib/polling/pollPolicy';

const DOMAIN_CHECK_POLL_MS = DOMAIN_CHECK_POLL.intervalMs;

function Harness({ load, pending }: { load: () => unknown; pending: boolean }) {
  usePolledResource(load, { ...DOMAIN_CHECK_POLL, enabled: pending });
  return null;
}

describe('useDomainCheckPoll', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('re-reads once per interval while a domain is pending, never on mount', async () => {
    const load = vi.fn(async () => undefined);
    render(<Harness load={load} pending />);
    await act(async () => { await Promise.resolve(); });
    expect(load).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(DOMAIN_CHECK_POLL_MS * 2); });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not poll once nothing is pending', async () => {
    const load = vi.fn(async () => undefined);
    const view = render(<Harness load={load} pending />);
    view.rerender(<Harness load={load} pending={false} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(DOMAIN_CHECK_POLL_MS * 3); });
    expect(load).not.toHaveBeenCalled();
  });
});
