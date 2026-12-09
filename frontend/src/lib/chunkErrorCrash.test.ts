// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const reportRenderCrash = vi.fn();
vi.mock('./reportError', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./reportError')>()),
  reportRenderCrash: (...args: unknown[]) => reportRenderCrash(...args),
}));
const writeSession = vi.fn();
vi.mock('./storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./storage')>()),
  writeSession: (...args: unknown[]) => writeSession(...args),
}));

const { reportAndRecoverFromChunkCrash } = await import('./chunkErrorRecovery');

describe('reportAndRecoverFromChunkCrash', () => {
  beforeEach(() => {
    reportRenderCrash.mockClear();
    writeSession.mockClear();
  });

  it('regression: a chunk error is reported once, recovery starts, and it answers true', () => {
    const error = Object.assign(new Error('Loading chunk 9 failed.'), { name: 'ChunkLoadError' });
    expect(reportAndRecoverFromChunkCrash(error, 'RoomWalk', 'at Walk')).toBe(true);
    expect(reportRenderCrash).toHaveBeenCalledTimes(1);
    expect(reportRenderCrash).toHaveBeenCalledWith(error, { boundary: 'RoomWalk', componentStack: 'at Walk' });
    expect(writeSession).toHaveBeenCalledTimes(1); // the loop-guarded recovery began
  });

  it('regression: a non-chunk error answers false, reports nothing and recovers nothing', () => {
    expect(reportAndRecoverFromChunkCrash(new Error('a real bug'), 'RoomWalk', null)).toBe(false);
    expect(reportRenderCrash).not.toHaveBeenCalled();
    expect(writeSession).not.toHaveBeenCalled();
  });
});
