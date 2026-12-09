import { describe, expect, it, vi, beforeEach } from 'vitest';
import { validateSpec } from '@seanhogg/builderforce-webcontainers-core/app';
import { displayState, serviceActions } from '@/lib/environments/serviceDisplay';

const loadLivePreview = vi.hoisted(() => vi.fn());
vi.mock('@/lib/siteApi', () => ({ loadLivePreview }));
const recorded = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string) => (error: unknown) => { recorded(what, error); } }));

const { containerEnvironment, containerSpec, containerTopology } = await import('./containerEnvironment');
const { containerRunTarget } = await import('./containerRunTarget');

const context = { projectId: '7', executionId: 12, loadFiles: async () => ({ files: {}, unreadable: [] }) };
const link = { url: 'https://preview.test/app', expiresInSeconds: 600, status: 'live' as const };
const NAMED = {
  ...link,
  services: [
    { id: 'web', label: 'Web', url: 'https://preview.test/web' },
    { id: 'api', label: 'API', url: 'https://preview.test/api' },
  ],
};

beforeEach(() => { loadLivePreview.mockReset(); recorded.mockReset(); });

async function startSession(first: typeof link | typeof NAMED = link) {
  loadLivePreview.mockResolvedValue(first);
  const started = await containerRunTarget.start(null, context);
  if (!started.ok) throw new Error('expected a session');
  return started.session;
}

describe('containerEnvironment', () => {
  it('projects each service as a long-running application, not a one-off task', () => {
    const view = containerEnvironment(link, [{ id: 'app', state: 'live', previewable: true, url: link.url }], { projectId: '7', updatedAt: 5 });
    expect(view?.services).toHaveLength(1);
    expect(view?.services[0]).toMatchObject({ id: 'app', oneShot: false, finished: false, state: 'running', url: link.url });
    expect(view?.freshness.updatedAt).toBe(5);
  });

  it('reads a booting service as starting and a detached one as stopped', () => {
    const view = containerEnvironment(link, [
      { id: 'web', state: 'starting', previewable: true },
      { id: 'api', state: 'stopped', previewable: true },
    ], { projectId: '7', updatedAt: 1 });
    expect(view?.services.map((s) => displayState(s))).toEqual(['starting', 'stopped']);
  });

  it('has no environment without a link', () => {
    expect(containerEnvironment(null, [], { projectId: '7', updatedAt: 1 })).toBeUndefined();
  });

  it('lays the services out as one layer, and has no layout for none', () => {
    const services = [{ id: 'web' }, { id: 'api' }] as never;
    expect(containerTopology(services, '7')?.layers).toEqual([['web', 'api']]);
    expect(containerSpec(services, '7').services.map((s) => s.id)).toEqual(['web', 'api']);
    expect(containerTopology([], '7')).toBeUndefined();
  });

  it('regression: the spec of a container preview is a valid application spec', () => {
    expect(validateSpec(containerSpec([{ id: 'web' }, { id: 'api' }], '7'))).toEqual([]);
  });
});

describe('container session environment', () => {
  it('regression: a container run now has an environment projection and a topology', async () => {
    const session = await startSession(NAMED);
    expect(session.environment?.()?.services.map((s) => s.id)).toEqual(['web', 'api']);
    expect(session.topology?.()?.layers).toEqual([['web', 'api']]);
  });

  it('regression: stopping a service detaches it, and starting re-attaches with a new ticket', async () => {
    const session = await startSession(NAMED);
    const changed = vi.fn();
    session.onState(changed);

    await session.stopService?.('api');
    expect(session.services().find((s) => s.id === 'api')?.state).toBe('stopped');
    expect(session.url('api')).toBeUndefined();
    expect(session.url('web')).toBe('https://preview.test/web');
    const stopped = session.environment?.()?.services.find((s) => s.id === 'api');
    expect(stopped && serviceActions(stopped)).toEqual(['start']);
    expect(changed).toHaveBeenCalled();

    loadLivePreview.mockResolvedValue(NAMED);
    await session.startService?.('api');
    expect(session.services().find((s) => s.id === 'api')?.state).toBe('live');
    expect(session.url('api')).toBe('https://preview.test/api');
  });

  it('regression: a service id core rejects (not a letter then letters, digits, _ or -) reports the topology failure instead of throwing', async () => {
    const session = await startSession({
      ...link,
      services: [{ id: '1web', label: 'Web', url: 'https://preview.test/web' }, { id: 'web.api', label: 'API', url: 'https://preview.test/api' }],
    });
    expect(session.topology?.()).toBeUndefined();
    expect(recorded).toHaveBeenCalledWith('Laying out the container service topology', expect.anything());
    // The environment projection does not depend on the spec being valid: the services still list.
    expect(session.environment?.()?.services.map((s) => s.id)).toEqual(['1web', 'web.api']);
  });

  it('regression: restart of a detached service brings it back', async () => {
    const session = await startSession(NAMED);
    await session.stopService?.('web');
    await session.restart('web');
    expect(session.services().find((s) => s.id === 'web')?.state).toBe('live');
  });
});
