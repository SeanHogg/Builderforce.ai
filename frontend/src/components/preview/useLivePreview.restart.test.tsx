import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const startRun = vi.hoisted(() => vi.fn());

vi.mock('@/lib/appBlueprintApi', () => ({ fetchProjectBlueprint: async () => null }));
vi.mock('@/lib/runTarget/projectRunFiles', () => ({
  loadProjectRunFiles: async () => ({ files: { 'builderforce.json': '{}' }, unreadable: [] }),
}));
vi.mock('@/lib/runTarget/runtimeTools/runtimeToolRouter', () => ({ serveRuntimeToolsFromThisTab: () => () => {} }));
vi.mock('@/lib/runTarget/runTargetRegistry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/runTarget/runTargetRegistry')>()),
  startRun,
}));

const { useLivePreview } = await import('./useLivePreview');
const { restartableRunFor, restartRunForAgents } = await import('@/lib/runTarget/runRestarts');
const { activeRunFor } = await import('@/lib/runTarget/activeRun');

function fakeSession() {
  return {
    targetId: 'browser',
    services: () => [],
    onState: () => () => {},
    stop: vi.fn(async () => {}),
    restart: vi.fn(async () => {}),
  };
}

beforeEach(() => {
  startRun.mockReset();
  startRun.mockImplementation(async () => ({ ok: true, session: fakeSession(), declined: [] }));
});

describe('useLivePreview run restart registration', () => {
  it('registers the held run for restart and unregisters it on unmount', async () => {
    const { unmount } = renderHook(() => useLivePreview({ projectId: 71 }));
    await waitFor(() => expect(restartableRunFor('71')).toBeDefined());
    expect(await restartableRunFor('71')!.manifestFiles()).toEqual({ 'builderforce.json': '{}' });
    unmount();
    expect(restartableRunFor('71')).toBeUndefined();
  });

  it('regression: restartRunForAgents restarts a run held only by the preview instead of failing', async () => {
    const { unmount } = renderHook(() => useLivePreview({ projectId: 72 }));
    await waitFor(() => expect(restartableRunFor('72')).toBeDefined());
    const firstCalls = startRun.mock.calls.length;
    const outcome = await restartRunForAgents('72');
    expect(outcome).toBe('restarted');
    expect(startRun.mock.calls.length).toBe(firstCalls + 1);
    unmount();
  });

  it('regression: a card\'s preview publishes and offers its run as that card\'s, never as a copy\'s', async () => {
    const { unmount } = renderHook(() => useLivePreview({ projectId: 74, siteId: 'a' }));
    await waitFor(() => expect(restartableRunFor('74', 'a')).toBeDefined());
    expect(activeRunFor('74', 'a')).toBeDefined();
    expect(activeRunFor('74', 'b')).toBeUndefined();
    expect(restartableRunFor('74', 'b')).toBeUndefined();
    unmount();
    expect(activeRunFor('74', 'a')).toBeUndefined();
  });

  it('a container is the project\'s own, also when a card shows it', async () => {
    startRun.mockImplementation(async () => ({ ok: true, session: { ...fakeSession(), targetId: 'container' }, declined: [] }));
    const { unmount } = renderHook(() => useLivePreview({ projectId: 75, siteId: 'a' }));
    await waitFor(() => expect(activeRunFor('75', 'b')).toBeDefined());
    expect(activeRunFor('75')?.siteId).toBeUndefined();
    unmount();
  });

  it('reports failed when the restarted run does not come back', async () => {
    const { unmount } = renderHook(() => useLivePreview({ projectId: 73 }));
    await waitFor(() => expect(restartableRunFor('73')).toBeDefined());
    startRun.mockImplementation(async () => ({ ok: false, declined: [] }));
    expect(await restartRunForAgents('73')).toBe('failed');
    unmount();
  });
});
