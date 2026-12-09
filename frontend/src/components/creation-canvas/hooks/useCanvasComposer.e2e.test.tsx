// @vitest-environment jsdom
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ComposerCommandsProvider } from '@seanhogg/builderforce-brain-embedded';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));
// The two seams a page provides around the composer: the Brain runtime (`useBrainConfig` throws without a BrainProvider; the host
// uses the canvas's own persistence, so nothing is read from it) and the `/` menu's label catalog (text only, no behaviour).
vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  useBrainConfig: () => ({ persistence: { sendMessages: async () => [] } }),
}));
vi.mock('@/lib/brain/useBrainComposerLabels', () => ({ useBrainComposerLabels: () => ({ options: {} }) }));

import { useCanvasComposer } from './useCanvasComposer';

const wrapper = ({ children }: { children: ReactNode }) => <ComposerCommandsProvider>{children}</ComposerCommandsProvider>;

/**
 * The REAL pipeline the canvas runs — `useCanvasComposer` (= `useCanvasComposerStarterKit` + `useCanvasComposerCommands`) over the
 * real `useSurfaceComposerCommands` (host, registry, `/` classification) — with only the board's own ports faked.
 */
function mount(over: { canEdit?: boolean; messages?: never[] } = {}) {
  const createApp = vi.fn(async () => ({ objectId: 'node-1' } as never));
  const selectApp = vi.fn();
  const showApp = vi.fn();
  const appendTimeline = vi.fn(() => 'id');
  const onAsk = vi.fn();
  const view = renderHook(() => {
    const [prompt, setPrompt] = useState('');
    const composer = useCanvasComposer({
      app: null, createApp, selectApp, showApp, canEdit: over.canEdit ?? true, prompt, setPrompt, appendTimeline: appendTimeline as never, messages: over.messages ?? [],
    });
    // What `CanvasComposer` does: publish its own submit (the armed verb) as the model submit.
    composer.composerCommands.modelSubmitRef.current = (text) => onAsk(text);
    return { prompt, setPrompt, composer };
  }, { wrapper });
  return { view, createApp, selectApp, appendTimeline, onAsk };
}

describe('the canvas composer, end to end', () => {
  it('regression: `/starter-kit react-node` on an empty editable board creates the first app, selects it, records two rows and never reaches the model', async () => {
    const { view, createApp, selectApp, appendTimeline, onAsk } = mount();
    await act(async () => { await Promise.resolve(); }); // the page's contribution registers /starter-kit

    act(() => { view.result.current.setPrompt('/starter-kit react-node'); });
    await act(async () => { view.result.current.composer.composerCommands.surface.submit(); });

    await waitFor(() => expect(createApp).toHaveBeenCalledTimes(1));
    expect(createApp).toHaveBeenCalledWith({ title: expect.stringContaining('React'), modality: 'designer', kitId: 'react-node' });
    await waitFor(() => expect(selectApp).toHaveBeenCalledWith('node-1'));

    // The person's line, then the host's answer: both on the board's timeline, both marked as command rows.
    await waitFor(() => expect(appendTimeline).toHaveBeenCalledTimes(2));
    const [input, reply] = appendTimeline.mock.calls as unknown as Array<[string, string, { composerCommand: { kind: string; jobId?: string } }, string]>;
    expect(input.slice(0, 2)).toEqual(['user', '/starter-kit react-node']);
    expect(input[2].composerCommand.kind).toBe('input');
    expect(reply[0]).toBe('assistant');
    expect(reply[1].length).toBeGreaterThan(0);
    expect(reply[2].composerCommand).toMatchObject({ kind: 'reply', jobId: input[2].composerCommand.jobId });
    expect(onAsk).not.toHaveBeenCalled();
    // The box is cleared once the line is taken.
    expect(view.result.current.prompt).toBe('');
  });

  it('regression: a line that is not a command goes to the model turn with the box\'s text, and records nothing', async () => {
    const { view, appendTimeline, onAsk } = mount();
    act(() => { view.result.current.setPrompt('make the header blue'); });
    await act(async () => { view.result.current.composer.composerCommands.surface.submit(); });
    expect(onAsk).toHaveBeenCalledWith('make the header blue');
    expect(appendTimeline).not.toHaveBeenCalled();
  });

  it('regression: the `//` escape sends the UNESCAPED line to the model turn in the same tick (never the stale box)', async () => {
    const { view, appendTimeline, onAsk } = mount();
    act(() => { view.result.current.setPrompt('//not a command'); });
    await act(async () => { view.result.current.composer.composerCommands.surface.submit(); });
    await waitFor(() => expect(onAsk).toHaveBeenCalledTimes(1));
    expect(onAsk).toHaveBeenCalledWith('/not a command');
    expect(appendTimeline).not.toHaveBeenCalled();
  });

  it('regression: `/help` alone does not start the conversation (command rows are not turns); a real message does', () => {
    const row = (role: 'user' | 'assistant', content: string, metadata: string | null) => ({ id: 1, role, content, metadata } as never);
    const command = [
      row('user', '/help', JSON.stringify({ composerCommand: 'input', jobId: 'j1' })),
      row('assistant', 'Commands', JSON.stringify({ composerCommand: 'reply', jobId: 'j1' })),
    ];
    expect(mount({ messages: command }).view.result.current.composer.conversationStarted).toBe(false);
    expect(mount({ messages: [...command, row('user', 'hello', null)] }).view.result.current.composer.conversationStarted).toBe(true);
    expect(mount().view.result.current.composer.conversationStarted).toBe(false);
  });
});
