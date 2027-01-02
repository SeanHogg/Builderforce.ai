import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunSession } from '@/lib/runTarget/runTarget';
import type { WorkspaceFileStore } from './workspaceFileStore';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));
// The workforce itself (its relay, gates and store) is `@builderforce/agent-workforce`'s, tested there: here only what /launch asks of it.
vi.mock('@/lib/workforce/tabWorkforces', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/workforce/tabWorkforces')>()),
  launchWorkforce: vi.fn(),
  stopWorkforce: vi.fn(async () => false),
  workforceFor: vi.fn(() => undefined),
}));

import { launchWorkforce, stopWorkforce, workforceFor } from '@/lib/workforce/tabWorkforces';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import { registerRunRestart } from '@/lib/runTarget/runRestarts';
import { webComposerCommandText, type ComposerTranslate } from '@/lib/brain/composerCommands/webComposerCommandText';
import { applicationRunStart, workspaceLaunchExecutor, type WebLaunchText, type WorkspaceRunStart } from './workspaceLaunch';
import { workspaceStarterKitExecutor } from './workspaceStarterKit';

const text: WebLaunchText = {
  started: (app) => `started ${app}`,
  restarted: (app) => `restarted ${app}`,
  declined: (app, code, detail) => `declined ${app} ${code}${detail ? ` ${detail}` : ''}`,
  restartFailed: (app) => `restart failed ${app}`,
  pending: (app) => `pending ${app}`,
  inPreview: (app) => `in preview ${app}`,
  noManifest: (app) => `no manifest ${app}`,
  launched: (count) => `launched ${count}`,
  alreadyLaunched: 'already launched',
  review: 'review: accept, then start',
  active: 'active',
  noModel: 'no model',
  grantsDeclined: 'grants declined',
  stopped: (app) => `stopped ${app}`,
  nothingToStop: (app) => `nothing ${app}`,
  notOnWeb: (choice) => `not on web ${choice}`,
};

const MANIFEST = '.builderforce/builderforce.json';
const withAgents = JSON.stringify({
  version: 1, name: 'Growth', services: {}, resources: { ai: { type: 'ai' } },
  agents: { scout: { role: 'Scout' }, writer: { role: 'Writer' } },
});
const withoutAgents = JSON.stringify({ version: 1, name: 'Shop', services: { web: { runtime: 'node' } } });

let nextId = 100;
const cleanups: Array<() => void> = [];

function fakeStore(files: Record<string, string>) {
  const map = new Map(Object.entries(files));
  const store = {
    id: nextId++,
    kind: 'server' as const,
    list: async () => [...map.keys()].map((path) => ({ path, content: '', type: 'file' as const })),
    read: async (path: string) => map.get(path) ?? '',
    write: async (path: string, content: string) => { map.set(path, content); },
    remove: async (path: string) => { map.delete(path); },
    search: async () => ({ matches: [], truncated: false }),
  } as unknown as WorkspaceFileStore;
  return { store, projectId: String(store.id), files: map };
}

const session = (): RunSession => ({ services: () => [], onState: () => () => undefined, stop: async () => undefined } as unknown as RunSession);

/** Publish a run for the project, the way the workspace application does. */
function holdRun(projectId: string, run: RunSession) {
  publishActiveRun({ projectId, session: run, declined: [], blueprint: null });
  cleanups.push(() => withdrawActiveRun(projectId, run));
}

/** The workspace application's restart: a NEW session is published (it reads the manifest again). */
function restartable(projectId: string, first: RunSession) {
  let current = first;
  const restart = vi.fn(async () => {
    withdrawActiveRun(projectId, current);
    current = session();
    holdRun(projectId, current);
    return true;
  });
  const stop = vi.fn(async () => { withdrawActiveRun(projectId, current); });
  cleanups.push(registerRunRestart(projectId, { restart, manifestFiles: async () => ({}), stop }));
  return { restart, stop, current: () => current };
}

const launchedWith = (agents: number, pending = true, state: string = pending ? 'pending' : 'accepted') => ({
  ok: true as const,
  already: false,
  launched: {
    org: { agents: Array.from({ length: agents }, (_, i) => ({ id: `a${i}` })) },
    grants: { active: () => !pending, state: () => state, activated: () => new Promise<boolean>(() => undefined) },
    workforce: { assignments: () => [], kickoff: vi.fn(() => ({ ok: true })) },
  } as never,
});

const lines = (reply: unknown) => (reply as { lines: string[] }).lines;

beforeEach(() => {
  vi.mocked(launchWorkforce).mockReset();
  vi.mocked(stopWorkforce).mockReset().mockResolvedValue(false);
  vi.mocked(workforceFor).mockReset().mockReturnValue(undefined);
});
afterEach(() => { cleanups.splice(0).forEach((cleanup) => cleanup()); });

describe('the web /launch', () => {
  it('regression: a run this tab holds is restarted so it reads the manifest, then the agents are launched and the reply says the grant review waits', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    const first = session();
    holdRun(projectId, first);
    const run = restartable(projectId, first);
    vi.mocked(launchWorkforce).mockResolvedValue(launchedWith(2));
    const startRun = vi.fn<() => Promise<WorkspaceRunStart>>();

    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun, text })({});

    expect(run.restart).toHaveBeenCalledTimes(1);
    expect(startRun).not.toHaveBeenCalled();
    // Launched in the RESTARTED run, never the one that predates the agents.
    expect(launchWorkforce).toHaveBeenCalledWith(projectId, run.current(), { start: true });
    expect(launchWorkforce).not.toHaveBeenCalledWith(projectId, first, expect.anything());
    expect(reply).toMatchObject({ kind: 'text', tone: 'info' });
    expect(lines(reply)).toEqual(['restarted Growth', 'launched 2', 'review: accept, then start']);
  });

  it('regression: with no run in this tab the host starts it and Play launches the agents in the run it publishes', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    const started = session();
    const startRun = vi.fn(async (): Promise<WorkspaceRunStart> => {
      // Studio's workspace application publishes the run before its start resolves.
      holdRun(projectId, started);
      return { status: 'started' };
    });
    vi.mocked(launchWorkforce).mockResolvedValue(launchedWith(3));

    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun, text })({});

    expect(startRun).toHaveBeenCalledTimes(1);
    expect(launchWorkforce).toHaveBeenCalledWith(projectId, started, { start: true });
    expect(lines(reply)).toEqual(['started Growth', 'launched 3', 'review: accept, then start']);
  });

  it('a run its surface is still starting is said to be starting at once; the same Play launches its agents once it is published', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    vi.mocked(launchWorkforce).mockResolvedValue(launchedWith(2));
    // The canvas shows its App surface; its auto-run publishes the run later.
    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun: async () => ({ status: 'opening' }), text, waitMs: 2_000 })({});
    expect(lines(reply)).toEqual(['pending Growth']);
    expect(launchWorkforce).not.toHaveBeenCalled();

    const late = session();
    holdRun(projectId, late);
    await vi.waitFor(() => expect(launchWorkforce).toHaveBeenCalledWith(projectId, late, { start: true }));
  });

  it('grants already declined in the held run: the reply says nothing runs', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    const first = session();
    holdRun(projectId, first);
    vi.mocked(workforceFor).mockReturnValue({ session: first } as never);
    vi.mocked(launchWorkforce).mockResolvedValue({ ...launchedWith(2, true, 'declined'), already: true });
    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun: vi.fn(), text })({});
    expect(lines(reply)).toEqual(['already launched', 'grants declined']);
  });

  it('a declined start says why and launches nothing', async () => {
    const { store } = fakeStore({ [MANIFEST]: withAgents });
    const startRun = async () => applicationRunStart({ ok: false, code: 'serviceDeclined', declined: [{ code: 'serviceDeclined', detail: 'wrangler' }] });
    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun, text })({});
    expect(reply).toMatchObject({ tone: 'error' });
    expect(lines(reply)).toEqual(['declined Growth serviceDeclined wrangler']);
    expect(launchWorkforce).not.toHaveBeenCalled();
  });

  it('a manifest with no agents: the run is brought up to date and the reply says the app runs in the preview', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withoutAgents });
    const first = session();
    holdRun(projectId, first);
    const run = restartable(projectId, first);

    const reply = await workspaceLaunchExecutor({ store, name: 'Shop', startRun: vi.fn(), text })({});

    expect(run.restart).toHaveBeenCalledTimes(1);
    expect(launchWorkforce).not.toHaveBeenCalled();
    expect(lines(reply)).toEqual(['restarted Shop', 'in preview Shop']);
  });

  it('a workforce already launched in the held run is not disrupted by a restart', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    const first = session();
    holdRun(projectId, first);
    const run = restartable(projectId, first);
    vi.mocked(workforceFor).mockReturnValue({ session: first } as never);
    vi.mocked(launchWorkforce).mockResolvedValue({ ...launchedWith(2, false), already: true });

    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun: vi.fn(), text })({});

    expect(run.restart).not.toHaveBeenCalled();
    expect(lines(reply)).toEqual(['already launched', 'active']);
  });

  it('agents with no model relay answer with the Agent World\'s own no-model sentence', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    holdRun(projectId, session());
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: false, code: 'no-model' });
    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun: vi.fn(), text })({});
    expect(reply).toMatchObject({ tone: 'error' });
    expect(lines(reply)).toEqual(['no model']);
  });

  it('a project with no manifest has nothing to launch beyond its preview, and starts nothing', async () => {
    const { store } = fakeStore({ 'index.html': '<p>hi</p>' });
    const startRun = vi.fn();
    const reply = await workspaceLaunchExecutor({ store, name: 'Site', startRun, text })({});
    expect(startRun).not.toHaveBeenCalled();
    expect(lines(reply)).toEqual(['no manifest Site']);
  });

  it('regression: /launch stop stops the workforce and the run', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    const first = session();
    holdRun(projectId, first);
    const run = restartable(projectId, first);
    vi.mocked(stopWorkforce).mockResolvedValue(true);

    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun: vi.fn(), text })({ environment: 'stop' });

    expect(stopWorkforce).toHaveBeenCalledWith(projectId, expect.any(String));
    expect(run.stop).toHaveBeenCalledTimes(1);
    expect(lines(reply)).toEqual(['stopped Growth']);
  });

  it('/launch stop with nothing running says so', async () => {
    const { store } = fakeStore({ [MANIFEST]: withAgents });
    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun: vi.fn(), text })({ environment: 'stop' });
    expect(lines(reply)).toEqual(['nothing Growth']);
  });

  it('the desktop-only choices (external, trust, an environment or a path) are answered as not on the web', async () => {
    const { store } = fakeStore({ [MANIFEST]: withAgents });
    const startRun = vi.fn();
    const run = workspaceLaunchExecutor({ store, name: 'Growth', startRun, text });
    for (const choice of ['external', 'trust', 'staging', 'web/index.html']) {
      expect(lines(await run({ environment: choice }))).toEqual([`not on web ${choice}`]);
    }
    expect(startRun).not.toHaveBeenCalled();
  });
});

describe('/launch on a board with two cards of one project', () => {
  /** A card's run, held and restartable like its workspace application holds it. */
  function cardRun(projectId: string, siteId: string, { stopped = false } = {}) {
    const run = { ...session(), stopped: () => stopped } as unknown as RunSession;
    publishActiveRun({ projectId, siteId, session: run, declined: [], blueprint: null });
    cleanups.push(() => withdrawActiveRun(projectId, run));
    const restart = vi.fn(async () => {
      withdrawActiveRun(projectId, run);
      const next = session();
      publishActiveRun({ projectId, siteId, session: next, declined: [], blueprint: null });
      cleanups.push(() => withdrawActiveRun(projectId, next));
      return true;
    });
    const stop = vi.fn(async () => undefined);
    cleanups.push(registerRunRestart(projectId, { restart, stop, manifestFiles: async () => ({}) }, siteId));
    return { run, restart, stop };
  }

  it('regression: one card\'s /launch never plays or restarts the other card\'s run', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    const other = cardRun(projectId, 'b');
    vi.mocked(workforceFor).mockReturnValue({ session: other.run } as never);
    vi.mocked(launchWorkforce).mockResolvedValue(launchedWith(2));
    const own = session();
    const startRun = vi.fn(async (): Promise<WorkspaceRunStart> => {
      publishActiveRun({ projectId, siteId: 'a', session: own, declined: [], blueprint: null });
      cleanups.push(() => withdrawActiveRun(projectId, own));
      return { status: 'started' };
    });

    await workspaceLaunchExecutor({ store, name: 'Growth', startRun, text, siteId: 'a' })({});

    expect(startRun).toHaveBeenCalledTimes(1);
    expect(other.restart).not.toHaveBeenCalled();
    expect(launchWorkforce).toHaveBeenCalledTimes(1);
    expect(launchWorkforce).toHaveBeenCalledWith(projectId, own, { start: true });
  });

  it('regression: a card whose run has stopped is started again by its own workspace', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    const own = cardRun(projectId, 'a', { stopped: true });
    const other = cardRun(projectId, 'b');
    vi.mocked(launchWorkforce).mockResolvedValue(launchedWith(2));
    const startRun = vi.fn();

    const reply = await workspaceLaunchExecutor({ store, name: 'Growth', startRun, text, siteId: 'a' })({});

    expect(own.restart).toHaveBeenCalledTimes(1);
    expect(other.restart).not.toHaveBeenCalled();
    expect(startRun).not.toHaveBeenCalled();
    expect(launchWorkforce).not.toHaveBeenCalledWith(projectId, own.run, expect.anything());
    expect(lines(reply)[0]).toBe('restarted Growth');
  });

  it('regression: one card\'s /launch stop leaves the other card\'s run and agents working', async () => {
    const { store, projectId } = fakeStore({ [MANIFEST]: withAgents });
    const other = cardRun(projectId, 'b');
    vi.mocked(workforceFor).mockReturnValue({ session: other.run } as never);
    const launchOf = (siteId: string) => workspaceLaunchExecutor({ store, name: 'Growth', startRun: vi.fn(), text, siteId });

    expect(lines(await launchOf('a')({ environment: 'stop' }))).toEqual(['nothing Growth']);
    expect(stopWorkforce).not.toHaveBeenCalled();
    expect(other.stop).not.toHaveBeenCalled();

    expect(lines(await launchOf('b')({ environment: 'stop' }))).toEqual(['stopped Growth']);
    expect(stopWorkforce).toHaveBeenCalledTimes(1);
    expect(other.stop).toHaveBeenCalledTimes(1);
  });
});

describe('the web /starter-kit beside /launch', () => {
  const t: ComposerTranslate = (key) => key;
  const kitText = webComposerCommandText(t);

  it('regression: offers /launch (hint and button) once the web /launch is registered, and restarts the held run for an agent kit', async () => {
    const { store, projectId } = fakeStore({});
    const first = session();
    holdRun(projectId, first);
    const run = restartable(projectId, first);

    const reply = await workspaceStarterKitExecutor({ store, name: 'Growth', confirm: async () => true, text: kitText, offerLaunch: true })({ kit: 'growth-workforce' });

    expect(reply).toMatchObject({ kind: 'text', tone: 'info', actions: [{ label: '/launch', command: '/launch' }] });
    expect(lines(reply)).toContain('kit.launchHint');
    expect(lines(reply)).toContain('kit.runRestarted');
    expect(run.restart).toHaveBeenCalledTimes(1);
  });

  it('an app kit (no agents) restarts nothing, and with no /launch registered offers none', async () => {
    const { store, projectId } = fakeStore({});
    const first = session();
    holdRun(projectId, first);
    const run = restartable(projectId, first);

    const reply = await workspaceStarterKitExecutor({ store, name: 'Shop', confirm: async () => true, text: kitText })({ kit: 'react-node' });

    expect(run.restart).not.toHaveBeenCalled();
    expect(lines(reply)).not.toContain('kit.launchHint');
    expect((reply as { actions?: unknown }).actions).toBeUndefined();
  });
});
