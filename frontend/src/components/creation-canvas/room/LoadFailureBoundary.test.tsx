import { Component, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const reportRenderCrash = vi.fn();
vi.mock('@/lib/reportError', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/reportError')>()),
  reportRenderCrash: (...args: unknown[]) => reportRenderCrash(...args),
}));
const writeSession = vi.fn();
vi.mock('@/lib/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/storage')>()),
  writeSession: (...args: unknown[]) => writeSession(...args),
}));

const { LoadFailureBoundary } = await import('./LoadFailureBoundary');

function Boom({ error }: { error: Error }): never {
  throw error;
}

/** Stands in for the generic boundary above: records what was re-thrown to it. */
class Outer extends Component<{ children: ReactNode }, { caught: Error | null }> {
  state = { caught: null as Error | null };
  static getDerivedStateFromError(caught: Error) { return { caught }; }
  render() { return this.state.caught ? <p data-testid="outer">{this.state.caught.message}</p> : this.props.children; }
}

describe('LoadFailureBoundary', () => {
  beforeEach(() => {
    reportRenderCrash.mockClear();
    writeSession.mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('regression: a chunk-load failure is reported, recovered, announced, and the host steps back', () => {
    const onFail = vi.fn();
    render(
      <LoadFailureBoundary boundary="RoomWalk" onFail={onFail}>
        <Boom error={Object.assign(new Error('Loading chunk 42 failed.'), { name: 'ChunkLoadError' })} />
      </LoadFailureBoundary>,
    );
    expect(reportRenderCrash).toHaveBeenCalledTimes(1);
    expect(reportRenderCrash.mock.calls[0]?.[1]).toMatchObject({ boundary: 'RoomWalk' });
    expect(writeSession).toHaveBeenCalled(); // the loop-guarded recovery started
    expect(onFail).toHaveBeenCalledTimes(1);
    expect(screen.getByText('chunkError.recovering')).toBeTruthy();
  });

  it('regression: a non-chunk error is re-thrown to the generic boundary, not reported or swallowed here', () => {
    const onFail = vi.fn();
    render(
      <Outer>
        <LoadFailureBoundary boundary="RoomWalk" onFail={onFail}>
          <Boom error={new Error('a real bug')} />
        </LoadFailureBoundary>
      </Outer>,
    );
    expect(screen.getByTestId('outer').textContent).toBe('a real bug');
    expect(reportRenderCrash).not.toHaveBeenCalled();
    expect(onFail).not.toHaveBeenCalled();
  });

  it('regression: fallback={null} renders no DOM at all (for a boundary inside an R3F canvas)', () => {
    const onFail = vi.fn();
    const { container } = render(
      <LoadFailureBoundary boundary="RoomWalk" onFail={onFail} fallback={null}>
        <Boom error={Object.assign(new Error('Loading chunk 42 failed.'), { name: 'ChunkLoadError' })} />
      </LoadFailureBoundary>,
    );
    expect(container.innerHTML).toBe('');
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('renders its children untouched when nothing fails', () => {
    render(<LoadFailureBoundary boundary="RoomWalk" onFail={vi.fn()}><p>fine</p></LoadFailureBoundary>);
    expect(screen.getByText('fine')).toBeTruthy();
  });
});
