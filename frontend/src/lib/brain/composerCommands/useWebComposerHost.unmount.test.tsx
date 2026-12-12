// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  ComposerCommandsProvider,
  createComposerCommandRegistry,
  useRegisterComposerCommands,
} from '@seanhogg/builderforce-brain-embedded';
import type { ShellCapability } from '@builderforce/agent-tools';
import { fakeWorkspaceStore } from '@/lib/workspace/fakeWorkspaceStore.test-util';
import { workspaceScanExecutor } from '@/lib/workspace/workspaceScan';
import { enComposerTranslate } from './enComposerTranslate.test-util';
import { webScanText } from './webWorkspaceCommandText';
import { useWebComposerHost } from './useWebComposerHost';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));
vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: vi.fn() }));
vi.mock('./useWebComposerCommandText', () => ({
  useWebComposerCommandText: () => ({
    unavailable: (id: string, reason: string) => `${id}: ${reason}`,
    invalid: (id: string) => id,
    problem: (problem: { code: string }) => problem.code,
    failed: (id: string, message: string) => `${id} failed: ${message}`,
  }),
}));

const registry = createComposerCommandRegistry(
  [{ id: 'scan', syntax: '/scan', args: [], example: '/scan' }],
  { describe: (id) => id },
);
const wrapper = ({ children }: { children: ReactNode }) => <ComposerCommandsProvider>{children}</ComposerCommandsProvider>;

describe('the web composer host stops running commands when the surface goes away', () => {
  it('regression: unmounting the surface aborts a running /scan (ESLint is killed, not left running)', async () => {
    const { store } = fakeWorkspaceStore({ 'eslint.config.js': '' });
    let shellSignal: AbortSignal | undefined;
    const run = vi.fn((_command: string, options?: { signal?: AbortSignal }) => new Promise((resolve) => {
      shellSignal = options?.signal;
      options?.signal?.addEventListener('abort', () => resolve({ ok: false, aborted: true, exitCode: 1, stdout: '' }));
    }));
    const shell = async () => ({ run }) as unknown as ShellCapability;
    const scan = workspaceScanExecutor({ store, name: 'My app', text: webScanText(enComposerTranslate), fix: false, shell });
    const persistence = { sendMessages: vi.fn(async () => []) };

    const view = renderHook(() => {
      useRegisterComposerCommands({ executors: { scan } });
      return useWebComposerHost({ registry, persistence: persistence as never });
    }, { wrapper });

    // The registration lands in an effect; the host reads the executors per line.
    await waitFor(async () => {
      await view.result.current.input({ text: '/scan', chatId: 1, jobId: 'j' });
      expect(run).toHaveBeenCalled();
    });
    expect(shellSignal).toBeDefined();
    expect(shellSignal!.aborted).toBe(false);

    view.unmount();

    expect(shellSignal!.aborted).toBe(true);
  });
});
