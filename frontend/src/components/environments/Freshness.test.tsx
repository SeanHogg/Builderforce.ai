import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { Freshness } = await import('./Freshness');

const shown = (updatedAt: number, canGoStale = true) => render(<Freshness updatedAt={updatedAt} canGoStale={canGoStale} />);

describe('Freshness', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
  afterEach(() => { vi.useRealTimers(); });

  it('regression: ticks "Updated Ns ago" and turns stale after 30s without an event', () => {
    const { container } = shown(1_000_000);
    expect(screen.getByText('Updated 0s ago')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(screen.getByText('Updated 5s ago')).toBeInTheDocument();
    expect(container.querySelector('[data-stale="true"]')).toBeNull();

    act(() => { vi.advanceTimersByTime(26_000); });
    expect(screen.getByText('No update for 31s · reconnecting')).toBeInTheDocument();
    expect(container.querySelector('[data-stale="true"]')).not.toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('No update from the runtime for over 30 seconds; reconnecting.');
  });

  it('regression: an idle in-tab (browser) run never reads stale, even after 60s', () => {
    const { container } = shown(1_000_000, false);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText('Updated 60s ago')).toBeInTheDocument();
    expect(container.querySelector('[data-stale="true"]')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('clears its interval on unmount', () => {
    const { unmount } = shown(1_000_000);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a fresh event resets it', () => {
    const view = shown(1_000_000);
    act(() => { vi.advanceTimersByTime(40_000); });
    view.rerender(<Freshness updatedAt={1_040_000} canGoStale />);
    expect(screen.getByText('Updated 0s ago')).toBeInTheDocument();
  });
});
