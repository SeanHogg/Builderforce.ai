/** A dev server that exits after it was ready serves nothing: the preview leaves `live`, and says why. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { DevServerExit } from '@/hooks/useProjectRuntime';
import { createRunLog } from '@/lib/runLog';

const server = vi.hoisted(() => ({ exit: undefined as undefined | ((exit: unknown) => void), refusal: undefined as unknown, application: vi.fn() }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/hooks/useProjectRuntime', () => ({
  useProjectRuntime: () => ({
    mountFiles: async () => undefined, runCommandAndWait: vi.fn(), writeFile: vi.fn(), startShell: vi.fn(),
    startDevServer: async (_onOutput: unknown, onExit: (exit: unknown) => void) => { if (server.refusal) throw server.refusal; server.exit = onExit; return 'https://preview/'; },
  }),
}));
vi.mock('@/hooks/useInstantPreview', () => ({ useInstantPreview: () => ({ start: async () => ({ kind: 'declined', reason: 'a server' }), write: () => false }) }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ warning: vi.fn() }) }));
vi.mock('@/lib/browserRuntime/siteTools', () => ({ buildCheckPort: vi.fn(), buildSite: vi.fn(), hasTypeScript: () => false, typecheckFiles: vi.fn() }));
vi.mock('./usePreviewGate', () => ({
  usePreviewGate: () => ({ checkResults: [], gateRunOnChecks: false, setGateRunOnChecks: vi.fn(), evaluate: () => ({ failed: false, blocked: false }), beginCheck: vi.fn() }),
}));
vi.mock('./useWorkspaceMount', () => ({ useWorkspaceMount: () => ({ assembleMountContents: async () => ({ 'package.json': '{}' }), ensureInstalled: async () => 0 }) }));
vi.mock('./workspaceApplication', () => ({
  createWorkspaceApplication: () => ({ start: server.application, stop: vi.fn(), restart: vi.fn(), status: vi.fn(), writeManifest: vi.fn(), detach: async () => undefined }),
}));

import { clearBuildFailures, readBuildFailures } from '@/lib/buildDiagnostics';
import { RuntimeInUse, RuntimeTaken } from '@/lib/browserRuntime/runtimeErrors';
import { useWorkspaceRun } from './useWorkspaceRun';

beforeEach(() => {
  server.exit = undefined;
  server.refusal = undefined;
  clearBuildFailures(62 as never);
});

async function ranApp(files: unknown[] = []) {
  const args = {
    store: { id: 62, kind: 'local' } as never, modality: 'designer' as never, files: files as never, setFiles: vi.fn(), fileContents: {}, setFileContents: vi.fn(),
    log: createRunLog(() => undefined, (key) => key),
  };
  const { result } = renderHook(() => useWorkspaceRun(args));
  await act(() => result.current.run());
  return result;
}
async function startedApp() {
  const result = await ranApp();
  expect(result.current.phase).toBe('live');
  return result;
}
const exit = (end: DevServerExit) => act(() => server.exit!(end));

it('regression: one that stopped by itself is a failed run', async () => {
  const result = await startedApp();
  exit({ error: new Error('Exited with code 1.'), taken: false });
  expect(result.current.phase).toBe('failed');
  expect(result.current.previewUrl).toBeUndefined();
});

it('regression: one whose runtime another window took is not running here, and did not fail', async () => {
  const result = await startedApp();
  exit({ error: new Error('taken'), taken: true });
  expect(result.current.phase).toBe('idle');
});

it('regression: an app that ran and runs no more is stopped until it is started again', async () => {
  const result = await startedApp();
  expect(result.current.stopped).toBe(false);
  exit({ error: new Error('taken'), taken: true });
  expect(result.current.stopped).toBe(true);
  await act(() => result.current.run());
  expect(result.current.stopped).toBe(false);
});

it('regression: a runtime taken before the server was ready leaves an app that is not running, and records no failure', async () => {
  server.refusal = new RuntimeTaken();
  expect((await ranApp()).current.phase).toBe('idle');
  expect(readBuildFailures(62 as never)).toEqual([]);
});

it('regression: so does one taken while an app with a manifest was starting', async () => {
  server.application.mockResolvedValueOnce({ ok: false, code: 'superseded', taken: true, declined: [] });
  expect((await ranApp([{ path: 'builderforce.json', type: 'file' }])).current.phase).toBe('idle');
  expect(readBuildFailures(62 as never)).toEqual([]);
});

it('regression: a runtime an agent works in is a failed run that says so', async () => {
  server.refusal = new RuntimeInUse();
  expect((await ranApp()).current.phase).toBe('failed');
  expect(readBuildFailures(62 as never)).toMatchObject([{ code: 'runtimeInUse' }]);
});

it('regression: the server of an earlier run says nothing about the one that replaced it', async () => {
  const result = await startedApp();
  const first = server.exit!;
  await act(() => result.current.run());
  act(() => first({ error: new Error('old'), taken: false }));
  expect(result.current.phase).toBe('live');
});
