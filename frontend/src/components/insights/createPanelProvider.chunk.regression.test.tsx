import { fireEvent, render, screen } from '@testing-library/react';
import { lazy, Suspense, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ reachable: false }));
vi.mock('@/lib/originReachability', () => ({ isOriginReachable: async () => net.reachable }));
vi.mock('@/components/SlideOutPanel', () => ({
  SlideOutPanel: ({ open, children }: { open: boolean; children?: ReactNode }) => (open ? <section>{children}</section> : null),
}));
vi.mock('@/components/RoleGate', () => ({ RoleGate: ({ children }: { children: ReactNode }) => <>{children}</> }));

import { requiredSurface } from '../recoverableSurface';
import { createPanelProvider } from './createPanelProvider';

const load = vi.fn(async () => {
  if (!net.reachable) throw Object.assign(new Error('Loading chunk 7 failed.'), { name: 'ChunkLoadError' });
  return { default: () => <p>split lens</p> };
});
/** Declared the way the hubs' registries declare theirs. */
const SplitLens = requiredSurface(() => {
  const Lazy = lazy(load);
  return function Split() {
    return <Suspense fallback={null}><Lazy /></Suspense>;
  };
});

type Id = 'split' | 'other';
const kit = createPanelProvider<Id>({
  name: 'TestPanel',
  namespace: 'insights.testhub',
  panels: [
    { id: 'split', titleKey: 'a', descKey: 'aDesc', capability: 'insights.delivery', render: () => <SplitLens /> },
    { id: 'other', titleKey: 'b', descKey: 'bDesc', capability: 'insights.delivery', render: () => <p>other lens</p> },
  ],
  widthStorageKey: 'test-insights',
});

function Page() {
  const panel = kit.usePanel();
  return (
    <>
      <button type="button" onClick={() => panel.open('split')}>open split</button>
      <button type="button" onClick={() => panel.open('other')}>open other</button>
    </>
  );
}

describe('an insights drawer whose lens cannot be loaded', () => {
  const realLocation = window.location;
  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  });

  it('regression: says so in the drawer, the next tab opens, and it recovers by a fresh import without a reload', async () => {
    const reload = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, reload } });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<kit.Provider><Page /></kit.Provider>);
    fireEvent.click(screen.getByText('open split'));
    expect(await screen.findByText('chunkError.offlineBody')).toBeTruthy();

    fireEvent.click(screen.getByText('open other'));
    expect(screen.getByText('other lens')).toBeTruthy();
    expect(screen.queryByText('chunkError.offlineBody')).toBeNull();

    fireEvent.click(screen.getByText('open split'));
    expect(await screen.findByText('chunkError.offlineBody')).toBeTruthy();
    net.reachable = true;
    window.dispatchEvent(new Event('online'));
    expect(await screen.findByText('split lens')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(3);
    expect(reload).not.toHaveBeenCalled();
  });
});
