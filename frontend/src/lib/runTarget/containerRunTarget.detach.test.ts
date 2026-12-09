import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunSession } from './runTarget';

const loadLivePreview = vi.hoisted(() => vi.fn());
vi.mock('@/lib/siteApi', () => ({ loadLivePreview }));

const { containerRunTarget } = await import('./containerRunTarget');

const LINK = { url: 'https://preview.test/app', expiresInSeconds: 600, status: 'live' as const };

async function startSession(): Promise<RunSession> {
  const started = await containerRunTarget.start(null, { projectId: '7', executionId: 3, loadFiles: async () => ({ files: {}, unreadable: [] }) });
  if (!started.ok) throw new Error('expected a session');
  return started.session;
}

beforeEach(() => {
  loadLivePreview.mockReset();
  loadLivePreview.mockResolvedValue(LINK);
});

describe('container session — stop is a detach', () => {
  it('states that its stop is a detach and that it has no logs, as data on the session', async () => {
    const session = await startSession();
    expect(session.stopKind).toBe('detach');
    expect(session.hasLogs).toBe(false);
  });

  it('detaching a service reads stopped in the session and its environment, without touching the container', async () => {
    const session = await startSession();
    await session.stopService?.('app');
    expect(session.services()[0]?.state).toBe('stopped');
    expect(session.environment?.()?.services[0]?.state).toBe('stopped');
    expect(loadLivePreview).toHaveBeenCalledTimes(1); // only the start's attach
  });

  it('reattaching a detached service brings it back once the new ticket is minted', async () => {
    const session = await startSession();
    await session.stopService?.('app');
    await session.startService?.('app');
    expect(session.services()[0]?.state).toBe('live');
    expect(session.url('app')).toBe(LINK.url);
  });

  it('regression: a failed reattach leaves the service detached', async () => {
    const session = await startSession();
    await session.stopService?.('app');
    loadLivePreview.mockRejectedValueOnce(new Error('ticket refused'));
    await expect(session.startService?.('app')).rejects.toThrow('ticket refused');
    expect(session.services()[0]?.state).toBe('stopped');
    expect(session.url('app')).toBeUndefined();
  });

  it('regression: a failed restart of a detached service leaves it detached too', async () => {
    const session = await startSession();
    await session.stopService?.('app');
    loadLivePreview.mockRejectedValueOnce(new Error('ticket refused'));
    await expect(session.restart('app')).rejects.toThrow('ticket refused');
    expect(session.services()[0]?.state).toBe('stopped');
  });
});
