// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { ComposerCommandsProvider, useComposerCommandContributions } from '@seanhogg/builderforce-brain-embedded';
import { ConfirmContext } from '@/components/confirmContext';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));

import { useWorkspaceComposerCommands } from './useWorkspaceComposerCommands';

function makeStore(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const store = {
    id: 9,
    kind: 'server' as const,
    list: async () => [...files.keys()].map((path) => ({ path, content: '', type: 'file' as const })),
    read: async (path: string) => files.get(path) ?? '',
    write: async (path: string, content: string) => { files.set(path, content); },
    remove: async (path: string) => { files.delete(path); },
    search: async () => ({ matches: [], truncated: false }),
  } as unknown as WorkspaceFileStore;
  return { store, files };
}

const wrapper = ({ children, confirm }: { children: ReactNode; confirm?: (o: unknown) => Promise<boolean> }) => (
  <ConfirmContext.Provider value={(confirm ?? null) as never}>
    <ComposerCommandsProvider>{children}</ComposerCommandsProvider>
  </ConfirmContext.Provider>
);

/** Registers the workspace's commands and reads back what the composer would see. */
function mount(props: Parameters<typeof useWorkspaceComposerCommands>[0], confirm?: (o: unknown) => Promise<boolean>) {
  return renderHook(() => {
    useWorkspaceComposerCommands(props);
    return useComposerCommandContributions();
  }, { wrapper: ({ children }) => wrapper({ children, confirm }) });
}

describe('useWorkspaceComposerCommands', () => {
  it('registers /starter-kit while the workspace is open and takes it back when it is not', async () => {
    const { store } = makeStore();
    const state = { enabled: true };
    const view = renderHook(() => {
      useWorkspaceComposerCommands({ store, name: 'My app', enabled: state.enabled });
      return useComposerCommandContributions();
    }, { wrapper: ({ children }) => wrapper({ children }) });
    await waitFor(() => expect(Object.keys(view.result.current.executors)).toEqual(['starter-kit']));
    state.enabled = false;
    view.rerender();
    await waitFor(() => expect(Object.keys(view.result.current.executors)).toEqual([]));
  });

  it('regression: with a way to start the run it registers /launch beside /starter-kit, and the kit reply offers it', async () => {
    const { store } = makeStore();
    const startRun = vi.fn(async () => ({ status: 'opening' as const }));
    const view = mount({ store, name: 'My app', startRun });
    await waitFor(() => expect(Object.keys(view.result.current.executors).sort()).toEqual(['launch', 'starter-kit']));
    const reply = await view.result.current.executors['starter-kit']!({ kit: 'react-node' });
    expect(reply).toMatchObject({ kind: 'text', actions: [{ command: '/launch' }] });
  });

  it('registers nothing when disabled or when there is no store', async () => {
    const { store } = makeStore();
    const disabled = mount({ store, name: 'My app', enabled: false });
    const none = mount({ store: null, name: '' });
    await Promise.resolve();
    expect(Object.keys(disabled.result.current.executors)).toEqual([]);
    expect(Object.keys(none.result.current.executors)).toEqual([]);
  });

  it('writes the kit through the workspace store', async () => {
    const { store, files } = makeStore();
    const view = mount({ store, name: 'My app' });
    await waitFor(() => expect(view.result.current.executors['starter-kit']).toBeDefined());
    const reply = await view.result.current.executors['starter-kit']!({ kit: 'react-node' });
    expect(reply.kind).toBe('text');
    expect(files.size).toBeGreaterThan(0);
  });

  it('asks through the app confirm dialog before overwriting, and an answer of no writes nothing', async () => {
    const { store, files } = makeStore({ 'package.json': '{"name":"mine"}' });
    const confirm = vi.fn<(options: unknown) => Promise<boolean>>(async () => false);
    const view = mount({ store, name: 'My app' }, confirm);
    await waitFor(() => expect(view.result.current.executors['starter-kit']).toBeDefined());
    await view.result.current.executors['starter-kit']!({ kit: 'react-node' });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({ confirmLabel: expect.any(String) });
    expect(files.get('package.json')).toBe('{"name":"mine"}');
  });

  it('regression: with codeCommands it registers /manifest, /loc, /scan and /scan-fix in the SAME contribution as /starter-kit and /launch', async () => {
    const { store } = makeStore();
    const startRun = vi.fn(async () => ({ status: 'opening' as const }));
    const view = mount({ store, name: 'My app', startRun, codeCommands: true });
    await waitFor(() => expect(Object.keys(view.result.current.executors).sort()).toEqual(['launch', 'loc', 'manifest', 'scan', 'scan-fix', 'starter-kit']));
  });

  it('regression: /loc runs through the registered executor instead of being refused as desktop-only', async () => {
    const { store } = makeStore({ 'src/a.ts': 'const a = 1;\n' });
    const view = mount({ store, name: 'My app', codeCommands: true });
    await waitFor(() => expect(view.result.current.executors.loc).toBeDefined());
    expect(await view.result.current.executors.loc!({})).toMatchObject({ kind: 'text', tone: 'info' });
  });

  it('regression: the manifest offers /launch only when the web /launch is registered (offerLaunch follows startRun)', async () => {
    const { store } = makeStore({ 'package.json': '{"name":"app"}' });
    const confirm = vi.fn<(options: unknown) => Promise<boolean>>(async () => true);
    const without = mount({ store, name: 'My app', codeCommands: true }, confirm);
    await waitFor(() => expect(without.result.current.executors.manifest).toBeDefined());
    expect(await without.result.current.executors.manifest!({ action: 'init' })).not.toHaveProperty('actions');
    const withLaunch = mount({ store, name: 'My app', codeCommands: true, startRun: async () => ({ status: 'opening' as const }) }, confirm);
    await waitFor(() => expect(withLaunch.result.current.executors.manifest).toBeDefined());
    expect(await withLaunch.result.current.executors.manifest!({ action: 'init' })).toMatchObject({ actions: [{ command: '/launch' }] });
  });

  it('regression: a viewer (not enabled) may still run /loc, which only reads; the writing commands say why they cannot', async () => {
    const { store } = makeStore();
    const view = mount({ store, name: 'My app', enabled: false, canMeasure: true, codeCommands: true, unavailableReason: 'You cannot edit this board' });
    await waitFor(() => expect(Object.keys(view.result.current.executors)).toEqual(['loc']));
    expect(Object.keys(view.result.current.unavailable).sort()).toEqual(['manifest', 'scan', 'scan-fix', 'starter-kit']);
    expect(view.result.current.unavailable.scan).toBe('You cannot edit this board');
  });

  it('a disabled workspace says why for every command, /loc included, and registers no executor', async () => {
    const { store } = makeStore();
    const view = mount({ store, name: 'My app', enabled: false, codeCommands: true, unavailableReason: 'This app has no code workspace' });
    await waitFor(() => expect(Object.keys(view.result.current.unavailable).sort()).toEqual(['loc', 'manifest', 'scan', 'scan-fix', 'starter-kit']));
    expect(Object.keys(view.result.current.executors)).toEqual([]);
  });

  it('regression: Studio with a non-code app open (startRun set, not enabled) gives every command the no-code-workspace reason, never "open an app"', async () => {
    const { store } = makeStore();
    const view = mount({ store, name: 'My app', enabled: false, startRun: async () => ({ status: 'opening' as const }), codeCommands: true, unavailableReason: 'This app has no code workspace' });
    await waitFor(() => expect(Object.keys(view.result.current.unavailable).sort()).toEqual(['loc', 'manifest', 'scan', 'scan-fix', 'starter-kit']));
    for (const reason of Object.values(view.result.current.unavailable)) expect(reason).toBe('This app has no code workspace');
  });

  it('regression: with starterKit false only the code commands register (the canvas registers its own kit commands)', async () => {
    const { store } = makeStore();
    const view = mount({ store, name: 'My app', codeCommands: true, starterKit: false });
    await waitFor(() => expect(Object.keys(view.result.current.executors).sort()).toEqual(['loc', 'manifest', 'scan', 'scan-fix']));
  });

  it('regression: /manifest move writes only after the app confirm dialog approves, and is declined with none mounted', async () => {
    const { store, files } = makeStore({ 'builderforce.json': '{"version":1}' });
    const view = mount({ store, name: 'My app', codeCommands: true });
    await waitFor(() => expect(view.result.current.executors.manifest).toBeDefined());
    await view.result.current.executors.manifest!({ action: 'move' });
    expect(files.has('builderforce.json')).toBe(true);
    expect(files.has('.builderforce/builderforce.json')).toBe(false);
  });

  it('with no confirm dialog mounted nothing is overwritten unasked', async () => {
    const { store, files } = makeStore({ 'package.json': '{"name":"mine"}' });
    const view = mount({ store, name: 'My app' });
    await waitFor(() => expect(view.result.current.executors['starter-kit']).toBeDefined());
    await view.result.current.executors['starter-kit']!({ kit: 'react-node' });
    expect(files.get('package.json')).toBe('{"name":"mine"}');
  });
});
