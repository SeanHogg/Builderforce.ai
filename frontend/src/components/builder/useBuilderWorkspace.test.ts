// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** What a person is asked when Run, Restart or Stop would end an agent's work in the page's one runtime. */
const held = vi.hoisted(() => ({
  inUse: false,
  order: [] as string[],
  restart: (): void => undefined,
  command: async (): Promise<void> => undefined,
  autoRun: async (): Promise<void> => undefined,
  confirm: vi.fn(async (_question: unknown) => true),
  run: vi.fn(async () => undefined),
  stop: vi.fn(async () => undefined),
  yield: vi.fn(async () => undefined),
}));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => held.confirm }));
vi.mock('@/lib/browserRuntime/previewRuntime', () => ({ sharedRuntimeInUse: () => held.inUse, yieldSharedPreviewRuntime: held.yield }));
vi.mock('./useWorkspaceRun', () => ({
  useWorkspaceRun: () => ({ application: { stop: held.stop }, phase: 'idle', previewPhase: 'idle', run: held.run, hasAgents: false }),
}));
vi.mock('./useAutoRun', () => ({
  hasRunnableEntry: () => true,
  useAutoRun: ({ run }: { run: () => Promise<void> }) => { held.autoRun = run; },
  useRunOnCommand: ({ run }: { run: () => Promise<void> }) => { held.command = run; },
}));
vi.mock('./usePreviewChrome', () => ({
  previewFramingFor: () => 'page',
  usePreviewChrome: ({ onRestart }: { onRestart: () => void }) => { held.restart = onRestart; return {}; },
}));
vi.mock('@/hooks/useCollaboration', () => ({ useCollaboration: () => ({ doc: null, connected: false }) }));
vi.mock('@/hooks/useLazyShell', () => ({ useLazyShell: () => () => undefined }));
vi.mock('@/lib/workspace/workspaceCommands', () => ({ cardAddress: (id: string) => id, useWorkspaceCommands: () => undefined }));
vi.mock('@/lib/voiceStudio', () => ({ useVoiceStudio: () => ({}) }));
vi.mock('@/lib/useModalityCopy', () => ({ useModalityCopy: () => () => ({ label: 'Website' }) }));
vi.mock('@/lib/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('./useWorkspaceLogs', () => ({ useWorkspaceLogs: () => ({ log: () => undefined, writeTerminal: () => undefined }) }));
vi.mock('./useWorkspaceFiles', () => ({ useWorkspaceFiles: () => ({ openFile: async () => undefined }) }));
vi.mock('./usePointAndEdit', () => ({ usePointAndEdit: () => ({}) }));
vi.mock('./media/useMediaStudio', () => ({ useMediaStudio: () => ({}) }));
vi.mock('./useProjectVersions', () => ({ useProjectVersions: () => ({}) }));
vi.mock('./CenterViewSwitch', () => ({ centerViewsFor: () => ['preview', 'code'] }));

import { useBuilderWorkspace } from './useBuilderWorkspace';

const open = () => renderHook(() => useBuilderWorkspace({ store: { id: 'local-1', kind: 'local' } as never, name: 'Shop', modality: 'designer', initialFiles: [], siteId: 'site' }));
/** Everything a person starts or stops the app with. */
const ACTS = {
  Run: (view: ReturnType<typeof open>) => view.result.current.runner.run(),
  Restart: async () => { held.restart(); await vi.waitFor(() => expect(held.confirm).toHaveBeenCalled()); await Promise.resolve(); },
  'a run command': () => held.command(),
};

beforeEach(() => {
  held.inUse = false;
  held.order = [];
  held.confirm.mockReset().mockResolvedValue(true);
  held.run.mockReset().mockImplementation(async () => { held.order.push('run'); });
  held.stop.mockReset().mockResolvedValue(undefined);
  held.yield.mockReset().mockImplementation(async () => { held.order.push('yield'); });
});

describe('starting or stopping the app while an agent works in the runtime', () => {
  it.each(Object.entries(ACTS))('regression: %s asks first, and a no leaves the agent at work', async (_name, doIt) => {
    held.inUse = true;
    held.confirm.mockResolvedValue(false);
    const view = open();
    await act(() => doIt(view));
    expect(held.confirm).toHaveBeenCalledExactlyOnceWith({
      title: 'sessions.stopWork.title', message: 'sessions.stopWork.message', confirmLabel: 'sessions.stopWork.confirm',
    });
    expect(held.order).toEqual([]);
  });

  it.each(Object.entries(ACTS))('regression: %s, once agreed to, frees the runtime before the app starts', async (_name, doIt) => {
    held.inUse = true;
    const view = open();
    await act(() => doIt(view));
    await vi.waitFor(() => expect(held.order).toEqual(['yield', 'run']));
  });

  it('regression: with no agent at work nothing is asked and nothing is taken away', async () => {
    const view = open();
    await act(() => view.result.current.runner.run());
    await act(() => held.command());
    expect(held.confirm).not.toHaveBeenCalled();
    expect(held.order).toEqual(['run', 'run']);
  });

  it('regression: Stop asks too, and stops only when agreed to', async () => {
    held.inUse = true;
    held.confirm.mockResolvedValueOnce(false);
    const view = open();
    await act(() => view.result.current.runner.stop());
    expect(held.stop).not.toHaveBeenCalled();
    await act(() => view.result.current.runner.stop());
    expect(held.stop).toHaveBeenCalledOnce();
  });

  it('the app that starts by itself never asks: it waits for the runtime instead', async () => {
    held.inUse = true;
    open();
    await act(() => held.autoRun());
    expect(held.confirm).not.toHaveBeenCalled();
  });
});
