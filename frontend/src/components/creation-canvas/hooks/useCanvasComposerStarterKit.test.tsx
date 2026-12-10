// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { ComposerCommandsProvider, useComposerCommandContributions } from '@seanhogg/builderforce-brain-embedded';
import type { SessionApp } from '@/lib/canvasSessionApp';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));

import { canvasStarterKitExecutor, useCanvasComposerStarterKit } from './useCanvasComposerStarterKit';

const text = { kitIssues: 'issues:', kitIssue: (issue: { code: string }) => `issue ${issue.code}`, launchHint: 'Run /launch' };

describe('canvasStarterKitExecutor', () => {
  it('regression: on a board with no app the kit becomes the first app, is selected, shown on the App surface, and is announced', async () => {
    const createApp = vi.fn(async () => ({ objectId: 'node-1', title: 'x', modality: 'designer', store: {} } as never));
    const selectApp = vi.fn();
    const showApp = vi.fn();
    const run = canvasStarterKitExecutor({ text: text as never, createApp, selectApp, showApp, added: (kit) => `Added ${kit}` });

    const reply = await run({ kit: 'react-node', with: ['postgres'] });

    expect(createApp).toHaveBeenCalledWith({ title: expect.stringContaining('React'), modality: 'designer', kitId: 'react-node', extras: ['postgres'] });
    expect(selectApp).toHaveBeenCalledWith('node-1');
    // The new app's preview (and an agent kit's Agent World) is what the person sees next.
    expect(showApp).toHaveBeenCalledTimes(1);
    expect(reply).toMatchObject({ kind: 'text', tone: 'info' });
    expect((reply as { lines: string[] }).lines[0]).toMatch(/^Added React/);
    // No agents in the kit: no /launch offer.
    expect((reply as { lines: string[] }).lines).toHaveLength(1);
  });

  it('regression: a kit with agents offers /launch, since nothing starts them until it runs', async () => {
    const createApp = vi.fn(async () => ({ objectId: 'node-2', title: 'x', modality: 'designer', store: {} } as never));
    const run = canvasStarterKitExecutor({ text: text as never, createApp, selectApp: vi.fn(), showApp: vi.fn(), added: (kit) => `Added ${kit}` });

    const reply = await run({ kit: 'growth-workforce' });

    expect(reply).toMatchObject({ kind: 'text', tone: 'info' });
    expect((reply as { lines: string[] }).lines).toContain('Run /launch');
  });

  it('a kit with issues makes no app and says why', async () => {
    const createApp = vi.fn();
    const run = canvasStarterKitExecutor({ text: text as never, createApp, selectApp: vi.fn(), showApp: vi.fn(), added: () => '' });

    const reply = await run({ kit: 'nope' });

    expect(createApp).not.toHaveBeenCalled();
    expect(reply).toMatchObject({ kind: 'text', tone: 'error' });
    expect((reply as { lines: string[] }).lines[0]).toBe('issues:');
  });

  it('a create that fails is not swallowed: the dispatch words it as the command failing', async () => {
    const run = canvasStarterKitExecutor({
      text: text as never, createApp: vi.fn(async () => { throw new Error('offline'); }), selectApp: vi.fn(), showApp: vi.fn(), added: () => '',
    });
    await expect(run({ kit: 'react-node' })).rejects.toThrow('offline');
  });
});

const store = {
  id: 4, kind: 'server' as const, list: async () => [], read: async () => '', write: async () => undefined, remove: async () => undefined,
  search: async () => ({ matches: [], truncated: false }),
} as unknown as WorkspaceFileStore;
const app = { nodeId: 'n1', title: 'My app', modality: 'designer', store } as unknown as SessionApp;
const wrapper = ({ children }: { children: ReactNode }) => <ComposerCommandsProvider>{children}</ComposerCommandsProvider>;

function mount(props: { app: SessionApp | null; canEdit: boolean }) {
  const createApp = vi.fn();
  const selectApp = vi.fn();
  const showApp = vi.fn();
  const view = renderHook((p: { app: SessionApp | null; canEdit: boolean }) => {
    useCanvasComposerStarterKit({ ...p, createApp, selectApp, showApp });
    return useComposerCommandContributions();
  }, { wrapper, initialProps: props });
  return { view, createApp, selectApp, showApp };
}

describe('useCanvasComposerStarterKit', () => {
  it('registers /starter-kit on an empty board, /starter-kit and /launch on a board with an app, and nothing for a viewer', async () => {
    const empty = mount({ app: null, canEdit: true });
    await waitFor(() => expect(Object.keys(empty.view.result.current.executors)).toEqual(['starter-kit']));

    const withApp = mount({ app, canEdit: true });
    await waitFor(() => expect(Object.keys(withApp.view.result.current.executors).sort()).toEqual(['launch', 'starter-kit']));

    const viewer = mount({ app: null, canEdit: false });
    await Promise.resolve();
    expect(Object.keys(viewer.view.result.current.executors)).toEqual([]);
  });

  it('regression: a disabled /starter-kit says WHY: a viewer cannot edit; an app with no code workspace has nowhere to take a kit; an editable empty board is not disabled', async () => {
    const viewer = mount({ app: null, canEdit: false });
    await waitFor(() => expect(Object.keys(viewer.view.result.current.unavailable)).toEqual(['starter-kit']));
    const viewerReason = viewer.view.result.current.unavailable['starter-kit'];
    expect(viewerReason).toEqual(expect.any(String));
    expect(viewerReason).not.toBe('');

    const noCode = mount({ app: { ...app, modality: 'document' } as unknown as SessionApp, canEdit: true });
    await waitFor(() => expect(Object.keys(noCode.view.result.current.unavailable)).toEqual(['starter-kit']));
    expect(noCode.view.result.current.unavailable['starter-kit']).not.toBe(viewerReason);

    const empty = mount({ app: null, canEdit: true });
    await waitFor(() => expect(Object.keys(empty.view.result.current.executors)).toEqual(['starter-kit']));
    expect(empty.view.result.current.unavailable).toEqual({});
  });

  it('regression: the empty board creates the app; once it has one the kit is written into it instead (never a second app)', async () => {
    const { view, createApp } = mount({ app: null, canEdit: true });
    createApp.mockResolvedValue({ objectId: 'n2' });
    await waitFor(() => expect(view.result.current.executors['starter-kit']).toBeDefined());
    await view.result.current.executors['starter-kit']!({ kit: 'react-node' });
    expect(createApp).toHaveBeenCalledTimes(1);

    view.rerender({ app, canEdit: true });
    await waitFor(() => expect(view.result.current.executors['launch']).toBeDefined());
    createApp.mockClear();
    await view.result.current.executors['starter-kit']!({ kit: 'react-node' });
    expect(createApp).not.toHaveBeenCalled();
  });
});

describe('the canvas /launch', () => {
  it('regression: with no run held in this tab it shows the App surface (whose auto-run starts the run) instead of starting a second one', async () => {
    const manifest = JSON.stringify({ version: 1, name: 'x', services: {} });
    const withManifest = {
      ...store, id: 41, list: async () => [{ path: '.builderforce/builderforce.json', type: 'file', content: manifest }],
    } as unknown as WorkspaceFileStore;
    const { view, showApp } = mount({ app: { ...app, store: withManifest } as unknown as SessionApp, canEdit: true });
    await waitFor(() => expect(view.result.current.executors['launch']).toBeDefined());
    // No run is ever published here: the reply says the app is starting on its App surface.
    vi.useFakeTimers();
    const pending = view.result.current.executors['launch']!({});
    await vi.advanceTimersByTimeAsync(130_000);
    vi.useRealTimers();
    const reply = await pending;
    expect(showApp).toHaveBeenCalledTimes(1);
    expect((reply as { lines: string[] }).lines.join(' ')).toMatch(/launch\.pending/);
  });
});
