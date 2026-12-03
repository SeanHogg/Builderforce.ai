// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardOnScreenProvider } from './BoardOnScreenContext';
import { getBrainDockLive } from './panelDockLink';
import { usePublishBrainDockLive } from './usePublishBrainDockLive';

const dockAt = (right: number) => {
  const el = document.createElement('aside');
  el.getBoundingClientRect = () => ({ right }) as DOMRect;
  return el;
};

const wrap = (onScreen: boolean) => function BoardWrapper({ children }: { children: ReactNode }) {
  return <BoardOnScreenProvider onScreen={onScreen}>{children}</BoardOnScreenProvider>;
};

afterEach(() => vi.unstubAllGlobals());

describe('usePublishBrainDockLive', () => {
  it('publishes the measured right edge from the board on screen', () => {
    const { unmount } = renderHook(() => usePublishBrainDockLive({ current: dockAt(372) }, 'left', 330), { wrapper: wrap(true) });
    expect(getBrainDockLive()).toEqual({ side: 'left', width: 330, right: 372 });
    unmount();
    expect(getBrainDockLive()).toBeNull();
  });

  it('regression: a hidden kept board publishes nothing', () => {
    renderHook(() => usePublishBrainDockLive({ current: dockAt(372) }, 'left', 330), { wrapper: wrap(false) });
    expect(getBrainDockLive()).toBeNull();
  });

  it('regression: a measured right of 0 is not published as the width', () => {
    renderHook(() => usePublishBrainDockLive({ current: dockAt(0) }, 'left', 330), { wrapper: wrap(true) });
    expect(getBrainDockLive()).toBeNull();
  });

  it('regression: re-measures when the dock or its box resizes, with no window resize', () => {
    let notify: () => void = () => {};
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { notify = callback; }
      observe() {}
      disconnect() {}
    });
    let right = 372;
    const dock = document.createElement('aside');
    dock.getBoundingClientRect = () => ({ right }) as DOMRect;
    const { unmount } = renderHook(() => usePublishBrainDockLive({ current: dock }, 'left', 330), { wrapper: wrap(true) });
    expect(getBrainDockLive()?.right).toBe(372);
    right = 120; // the rail collapsed
    notify();
    expect(getBrainDockLive()?.right).toBe(120);
    unmount();
  });
});
