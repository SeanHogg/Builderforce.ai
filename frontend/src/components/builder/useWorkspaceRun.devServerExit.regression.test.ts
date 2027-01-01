/** A dev server that exits after it was ready serves nothing: the preview leaves `live`, and says why. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { DevServerExit } from '@/hooks/useProjectRuntime';
import { createRunLog } from '@/lib/runLog';

const server = vi.hoisted(() => ({ exit: undefined as undefined | ((exit: unknown) => void) }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/hooks/useProjectRuntime', () => ({
  useProjectRuntime: () => ({
    mountFiles: async () => undefined, runCommandAndWait: vi.fn(), writeFile: vi.fn(), startShell: vi.fn(),
    startDevServer: async (_onOutput: unknown, onExit: (exit: unknown) => void) => { server.exit = onExit; return 'https://preview/'; },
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
  createWorkspaceApplication: () => ({ start: vi.fn(), stop: vi.fn(), restart: vi.fn(), status: vi.fn(), writeManifest: vi.fn(), detach: async () => undefined }),
}));

import { useWorkspaceRun } from './useWorkspaceRun';

beforeEach(() => { server.exit = undefined; });

async function startedApp() {
  const args = {
    store: { id: 62, kind: 'local' } as never, modality: 'designer' as never, files: [], setFiles: vi.fn(), fileContents: {}, setFileContents: vi.fn(),
    log: createRunLog(() => undefined, (key) => key),
  };
  const { result } = renderHook(() => useWorkspaceRun(args));
  await act(() => result.current.run());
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

it('regression: the server of an earlier run says nothing about the one that replaced it', async () => {
  const result = await startedApp();
  const first = server.exit!;
  await act(() => result.current.run());
  act(() => first({ error: new Error('old'), taken: false }));
  expect(result.current.phase).toBe('live');
});
