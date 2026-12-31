// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

const reach = vi.hoisted(() => ({ reachable: false, pending: null as Promise<boolean> | null }));
vi.mock('@/lib/originReachability', () => ({ isOriginReachable: async () => reach.pending ?? reach.reachable }));

import { ChunkErrorBoundary } from './ChunkErrorBoundary';

let broken = true;
function Lazy() {
  if (broken) throw Object.assign(new Error('Loading chunk 7 failed.'), { name: 'ChunkLoadError' });
  return <p>loaded</p>;
}

describe('ChunkErrorBoundary with no network', () => {
  beforeEach(() => {
    broken = true;
    reach.reachable = false;
    reach.pending = null;
    sessionStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each([false, true])('regression: says the app cannot be reached, never "updating", and loads once it can be (compact %s)', async (compact) => {
    render(<ChunkErrorBoundary compact={compact}><Lazy /></ChunkErrorBoundary>);
    expect(await screen.findByText('chunkError.offlineBody')).toBeTruthy();
    expect(screen.queryByText('chunkError.recovering')).toBeNull();
    expect(screen.getByText('chunkError.reload')).toBeTruthy();

    broken = false;
    reach.reachable = true;
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(await screen.findByText('loaded')).toBeTruthy();
  });

  it('regression: a parent re-render while the recovery runs still says "updating"', async () => {
    let answer: (reachable: boolean) => void = () => {};
    reach.pending = new Promise((resolve) => { answer = resolve; });
    const { rerender } = render(<ChunkErrorBoundary><Lazy /></ChunkErrorBoundary>);
    rerender(<ChunkErrorBoundary><Lazy /></ChunkErrorBoundary>);
    expect(screen.getByText('chunkError.recovering')).toBeTruthy();
    await act(async () => { answer(false); });
  });

  it('regression: unmounted while the probe is pending, it starts no retry afterwards', async () => {
    let answer: (reachable: boolean) => void = () => {};
    reach.pending = new Promise((resolve) => { answer = resolve; });
    const listen = vi.spyOn(window, 'addEventListener');
    const { unmount } = render(<ChunkErrorBoundary><Lazy /></ChunkErrorBoundary>);
    unmount();
    listen.mockClear();
    await act(async () => { answer(false); });
    expect(listen.mock.calls.map(([type]) => type)).not.toContain('online');
  });
});
