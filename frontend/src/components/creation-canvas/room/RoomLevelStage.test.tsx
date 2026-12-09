import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomCreation } from '@/lib/canvas/roomCreations';

const reportRenderCrash = vi.fn();
/**
 * Per-test control of the level's chunk: a fresh gate every test (so no test depends on the
 * order of another), and an optional failure the import rejects with.
 */
const chunk = vi.hoisted(() => ({
  gate: Promise.resolve(),
  release: () => {},
  rejectWith: null as Error | null,
}));
vi.mock('@/lib/reportError', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/reportError')>()),
  reportRenderCrash: (...args: unknown[]) => reportRenderCrash(...args),
}));
vi.mock('@/lib/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/storage')>()),
  writeSession: vi.fn(),
}));
vi.mock('@/lib/gameTargets', () => ({
  robloxLevelFromUrl: () => ({ partCount: 3, scene: { props: [] } }),
}));

let failure: Error | null = null;
vi.mock('../world3d/WorldViewport', async () => {
  await chunk.gate;
  const WorldViewport = () => {
    if (failure) throw failure;
    return <div data-testid="world-viewport" />;
  };
  return { WorldViewport };
});
// The mocked module is evaluated once and reused across `vi.resetModules()`, so a per-test download
// failure cannot be injected from its factory; reject at the loader, read at call time, instead.
vi.mock('../world3d/LazyWorldViewport', async (importOriginal) => {
  const original = await importOriginal<typeof import('../world3d/LazyWorldViewport')>();
  return {
    ...original,
    loadWorldViewport: () => (chunk.rejectWith ? Promise.reject(chunk.rejectWith) : original.loadWorldViewport()),
  };
});

/**
 * Every test gets its own module registry — so `next/dynamic` has not cached the chunk — and
 * therefore its own copy of React, which is why testing-library and the boundary are imported
 * from the SAME fresh registry here rather than statically.
 */
async function load() {
  vi.resetModules();
  const react = await import('react');
  const testing = await import('@testing-library/react');
  const { RoomLevelStage } = await import('./RoomLevelStage');
  /** Stands in for the generic boundary above: records what was re-thrown to it. */
  class Outer extends react.Component<{ children: ReactNode }, { caught: Error | null }> {
    state = { caught: null as Error | null };
    static getDerivedStateFromError(caught: Error) { return { caught }; }
    render() { return this.state.caught ? <p data-testid="outer">{this.state.caught.message}</p> : this.props.children; }
  }
  return { ...testing, RoomLevelStage, Outer };
}

const creation = { id: 'g1', placeUrl: 'https://www.roblox.com/games/1/x' } as unknown as RoomCreation;
describe('RoomLevelStage', () => {
  beforeEach(() => {
    failure = null;
    chunk.rejectWith = null;
    chunk.gate = new Promise<void>((resolve) => { chunk.release = resolve; });
    reportRenderCrash.mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('regression: while the level chunk is still loading the room says so (common.loading, role=status)', async () => {
    const { render, screen, RoomLevelStage } = await load();
    render(<RoomLevelStage creation={creation} title="Obby" onBack={vi.fn()} onOpenFull={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toBe('common.loading');
    expect(screen.queryByTestId('world-viewport')).toBeNull();
    chunk.release();
    expect(await screen.findByTestId('world-viewport')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('plays the level through the shared lazy viewport', async () => {
    chunk.release();
    const { render, screen, RoomLevelStage } = await load();
    render(<RoomLevelStage creation={creation} title="Obby" onBack={vi.fn()} onOpenFull={vi.fn()} />);
    expect(await screen.findByTestId('world-viewport')).toBeTruthy();
  });

  it('regression: a level that crashes with a chunk error is reported and steps back to the room', async () => {
    chunk.release();
    failure = Object.assign(new Error('Loading chunk 7 failed.'), { name: 'ChunkLoadError' });
    const { render, RoomLevelStage } = await load();
    const onBack = vi.fn();
    render(<RoomLevelStage creation={creation} title="Obby" onBack={onBack} onOpenFull={vi.fn()} />);
    await vi.waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(reportRenderCrash).toHaveBeenCalledTimes(1);
    expect(reportRenderCrash.mock.calls[0]?.[1]).toMatchObject({ boundary: 'RoomLevelStage' });
  });

  it('regression: a level CHUNK that fails to download is reported and steps back to the room', async () => {
    chunk.rejectWith = Object.assign(new Error('Loading chunk 8 failed.'), { name: 'ChunkLoadError' });
    chunk.release();
    const { render, RoomLevelStage } = await load();
    const onBack = vi.fn();
    render(<RoomLevelStage creation={creation} title="Obby" onBack={onBack} onOpenFull={vi.fn()} />);
    await vi.waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(reportRenderCrash).toHaveBeenCalledTimes(1);
    expect(reportRenderCrash.mock.calls[0]?.[1]).toMatchObject({ boundary: 'RoomLevelStage' });
  });

  it('regression: a non-chunk crash inside the level reaches the generic boundary, never a silent "back"', async () => {
    chunk.release();
    failure = new Error('a real bug');
    const { render, screen, RoomLevelStage, Outer } = await load();
    const onBack = vi.fn();
    render(
      <Outer>
        <RoomLevelStage creation={creation} title="Obby" onBack={onBack} onOpenFull={vi.fn()} />
      </Outer>,
    );
    expect((await screen.findByTestId('outer')).textContent).toBe('a real bug');
    expect(onBack).not.toHaveBeenCalled();
    expect(reportRenderCrash).not.toHaveBeenCalled();
  });

  it('the back button still steps back', async () => {
    chunk.release();
    const { render, screen, fireEvent, RoomLevelStage } = await load();
    const onBack = vi.fn();
    render(<RoomLevelStage creation={creation} title="Obby" onBack={onBack} onOpenFull={vi.fn()} />);
    fireEvent.click(screen.getByTestId('room-level-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
