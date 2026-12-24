import { describe, expect, it, vi } from 'vitest';
import type { RunLogLine } from './runTarget';
import type { RunStageEvent } from './runProgress';

type Listener = (change: { serviceId: string; from: string; to: string }) => void;
const fake = vi.hoisted(() => ({
  listeners: new Set<(change: { serviceId: string; from: string; to: string }) => void>(),
  print: undefined as undefined | ((serviceId: string, text: string) => void),
}));

vi.mock('@/lib/browserRuntime/previewRuntimeOptions', () => ({ PER_APP_PREVIEW_ORIGINS: true }));
vi.mock('@/lib/browserRuntime/previewRuntime', () => ({
  previewRelayHost: () => 'preview.builderforce.ai',
  bootChildPreviewRuntime: async () => ({ writeTree: () => undefined, dispose: () => undefined, security: () => ({ events: () => [] }) }),
}));
vi.mock('@seanhogg/builderforce-webcontainers/app', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-webcontainers/app')>()),
  createNodeProvider: () => ({ id: 'node' }),
  startApplicationRuntime: () => {
    let controller!: ReadableStreamDefaultController<{ serviceId: string; text: string; at: number; source: 'output' }>;
    const logs = new ReadableStream({ start: (c) => { controller = c; } });
    fake.print = (serviceId, text) => controller.enqueue({ serviceId, text, at: 1, source: 'output' });
    return {
      applicationId: 'child-app',
      onStateChange: (listener: Listener) => { fake.listeners.add(listener); return () => { fake.listeners.delete(listener); }; },
      onError: () => () => undefined,
      // Booting: the service starts, prints, and is ready.
      start: async () => {
        fake.listeners.forEach((l) => l({ serviceId: 'worker', from: 'preparing', to: 'starting' }));
        fake.print?.('worker', 'listening on 8787');
        await new Promise((resolve) => setTimeout(resolve, 0));
        fake.listeners.forEach((l) => l({ serviceId: 'worker', from: 'starting', to: 'ready' }));
      },
      // The watch may already have let go of the stream (the group's disposer stops it first).
      dispose: async () => { try { controller.close(); } catch { /* already cancelled by the watcher */ } },
      listServices: () => [],
      getUrl: () => undefined,
      logs: () => logs,
    };
  },
}));

const { childEnvironmentGroup } = await import('./childEnvironmentGroup');

describe('childEnvironmentGroup progress', () => {
  it('regression: a child environment\'s boot stages reach the terminal', async () => {
    const stages: RunStageEvent[] = [];
    const lines: RunLogLine[] = [];
    const group = childEnvironmentGroup('7', [{
      name: 'api',
      files: { 'worker.js': '', 'package.json': '{}' },
      spec: { services: [{ id: 'worker', runtime: 'node', command: 'node worker.js' }] },
      budget: { wallSeconds: 60 },
      children: [],
    } as never], { stage: (e) => stages.push(e), output: (l) => lines.push(l) });

    await group.start();
    expect(stages).toEqual([
      { stage: 'preparing', what: 'runtime', host: 'preview.builderforce.ai', environment: 'api' },
      { stage: 'preparing', what: 'mounted', count: 2, environment: 'api' },
      { stage: 'starting', serviceId: 'api/worker', command: 'node worker.js' },
      { stage: 'ready', serviceId: 'api/worker' },
    ]);
    // The child's output, named by its path — the id the parent session lists the service under.
    expect(lines).toEqual([{ serviceId: 'api/worker', text: 'listening on 8787', at: 1 }]);
    await group.dispose();
  });
});
