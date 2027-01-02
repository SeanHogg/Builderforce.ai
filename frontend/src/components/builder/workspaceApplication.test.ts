/**
 * The workspace application owns a Studio / Canvas App run's lifetime: while it holds a run, the run is served to
 * other tabs' agents and can be restarted for a newly declared agent team; a release withdraws both.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunSession } from '@/lib/runTarget/runTarget';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import { activeRunFor } from '@/lib/runTarget/activeRun';
import { restartRunForAgents } from '@/lib/runTarget/runRestarts';
import { createWorkspaceApplication } from './workspaceApplication';

const served = vi.hoisted(() => ({ count: 0, releases: 0 }));
const started = vi.hoisted(() => ({ sessions: [] as RunSession[] }));

vi.mock('@/lib/runTarget/runtimeTools/runtimeToolRouter', () => ({
  serveRuntimeToolsFromThisTab: () => {
    served.count++;
    return () => { served.releases++; };
  },
}));

vi.mock('@/lib/runTarget/runTargetRegistry', () => ({
  RUN_TARGETS: { browser: {} },
  startRun: async () => {
    if (declines.next) return { ok: false, declined: [{ targetId: 'browser', code: declines.next }] };
    let stopped = false;
    const agentsOnly = noServices.next;
    const session = {
      targetId: 'browser',
      services: () => (agentsOnly ? [] : [{ id: 'web', label: 'web', state: stopped ? 'stopped' : 'live', previewable: true }]),
      stop: async () => { stopped = true; },
      onState: () => () => undefined,
    } as unknown as RunSession;
    started.sessions.push(session);
    return { ok: true, session, declined: [] };
  },
}));

const store = (id: number) => ({ id }) as unknown as WorkspaceFileStore;

/** The next run started has no services: an agents-only app. */
const noServices = vi.hoisted(() => ({ next: false }));
/** The run target declines the next start with this. */
const declines = vi.hoisted(() => ({ next: null as string | null }));

beforeEach(() => {
  served.count = 0;
  served.releases = 0;
  started.sessions = [];
  noServices.next = false;
  declines.next = null;
});

describe('createWorkspaceApplication', () => {
  it('regression: serves its run to other tabs while it holds one, and stops serving on stop and detach', async () => {
    const application = createWorkspaceApplication(store(41), () => undefined);
    expect(await application.start()).toMatchObject({ ok: true, running: true });
    expect(served).toEqual({ count: 1, releases: 0 });
    // A second start of a live run starts (and serves) nothing new.
    await application.start();
    expect(served.count).toBe(1);

    await application.stop();
    expect(served).toEqual({ count: 1, releases: 1 });
    expect(activeRunFor('41')).toBeUndefined();

    await application.start();
    await application.detach();
    expect(served).toEqual({ count: 2, releases: 2 });
  });

  it('regression: restarts its run for an added agent team, publishing the new session', async () => {
    const application = createWorkspaceApplication(store(42), () => undefined);
    expect(await restartRunForAgents('42')).toBe('not-running');

    await application.start();
    const first = started.sessions[0];
    expect(activeRunFor('42')?.session).toBe(first);

    expect(await restartRunForAgents('42')).toBe('restarted');
    expect(started.sessions).toHaveLength(2);
    expect(activeRunFor('42')?.session).toBe(started.sessions[1]);
    expect(first.services()[0].state).toBe('stopped');
    // Served once at a time across the restart.
    expect(served.count - served.releases).toBe(1);

    await application.stop();
    expect(await restartRunForAgents('42')).toBe('not-running');
  });

  it('regression: two cards of one project restart and stop apart', async () => {
    const a = createWorkspaceApplication(store(45), () => undefined, { siteId: 'a' });
    const b = createWorkspaceApplication(store(45), () => undefined, { siteId: 'b' });
    await a.start();
    await b.start();
    const [ofA, ofB] = started.sessions;
    expect(await restartRunForAgents('45', 'a')).toBe('restarted');
    expect(activeRunFor('45', 'a')?.session).not.toBe(ofA);
    expect(activeRunFor('45', 'b')?.session).toBe(ofB);
    expect(ofB!.services()[0]!.state).toBe('live');

    await a.stop();
    expect(await restartRunForAgents('45', 'a')).toBe('not-running');
    expect(await restartRunForAgents('45', 'b')).toBe('restarted');
    await b.stop();
  });

  it('regression: a start another app\'s replaced says the runtime was taken; any other decline does not', async () => {
    const application = createWorkspaceApplication(store(44), () => undefined);
    declines.next = 'superseded';
    expect(await application.start()).toMatchObject({ ok: false, code: 'superseded', taken: true });
    declines.next = 'noFiles';
    expect(await application.start()).not.toHaveProperty('taken');
  });

  it('regression: a second start leaves an agents-only run (no services) and its workforce alone', async () => {
    noServices.next = true;
    const application = createWorkspaceApplication(store(43), () => undefined);
    await application.start();
    await application.start();
    expect(started.sessions).toHaveLength(1);
    expect(activeRunFor('43')?.session).toBe(started.sessions[0]);
    await application.stop();
  });
});
