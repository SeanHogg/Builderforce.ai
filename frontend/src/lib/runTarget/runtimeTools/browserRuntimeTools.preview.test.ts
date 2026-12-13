import { describe, expect, it, vi } from 'vitest';
import { runBrowserRuntimeTool, type BrowserToolDeps } from './browserRuntimeTools';
import type { ActiveRun } from '../activeRun';
import type { RunService, RunSession } from '../runTarget';

const deps = (): BrowserToolDeps => ({
  capture: vi.fn(async (url: string) => ({ imageDataUrl: 'data:image/jpeg;base64,AA', width: 1280, height: 800, url })),
  runtime: () => null,
  ownsRuntime: () => true,
  logIdleMs: 5,
});

function runOf(services: RunService[]): ActiveRun {
  const session: RunSession = {
    targetId: 'browser',
    services: () => services,
    url: (id) => services.find((s) => s.id === id)?.url,
    logs: () => new ReadableStream({ start: (controller) => controller.close() }),
    restart: vi.fn(async () => undefined),
    stop: async () => undefined,
    onState: () => () => undefined,
  };
  return { projectId: '7', session, declined: [] } as unknown as ActiveRun;
}

describe('runtime.preview_url default service', () => {
  it('regression: picks the site, not an earlier API on port 8000', async () => {
    const run = runOf([
      { id: 'api', state: 'live', previewable: true, role: 'backend', url: 'https://p/__port/8000/' },
      { id: 'web', state: 'live', previewable: true, role: 'frontend', url: 'https://p/__port/5173/' },
    ]);
    expect(await runBrowserRuntimeTool(run, 'runtime.preview_url', { projectId: 7 }, deps())).toMatchObject({ ok: true, serviceId: 'web', url: 'https://p/__port/5173/' });
  });
});
