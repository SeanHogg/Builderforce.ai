import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const surface = vi.hoisted(() => ({ input: null as null | Record<string, unknown> }));
vi.mock('@/lib/brain/composerCommands/useSurfaceComposerCommands', () => ({
  useSurfaceComposerCommands: (input: Record<string, unknown>) => { surface.input = input; return { submit: input.submit }; },
}));

import { CANVAS_COMMAND_CHAT_ID } from '../canvasComposerPersistence';
import { useCanvasComposerCommands } from './useCanvasComposerCommands';

function mount(over: { prompt?: string; setPrompt?: (next: string | ((current: string) => string)) => void; appendTimeline?: ReturnType<typeof vi.fn> } = {}) {
  const appendTimeline = over.appendTimeline ?? vi.fn(() => 'id');
  const setPrompt = over.setPrompt ?? vi.fn();
  const view = renderHook(() => useCanvasComposerCommands({ prompt: over.prompt ?? '', setPrompt, appendTimeline: appendTimeline as never, messages: [] }));
  return { view, appendTimeline, setPrompt };
}

describe('useCanvasComposerCommands', () => {
  it('regression: the board is the one open chat (nothing to create or re-read), and a line that is not a command goes to the composer\'s own submit', async () => {
    const { view } = mount();
    expect(await (surface.input!.ensureChatId as () => Promise<number>)()).toBe(CANVAS_COMMAND_CHAT_ID);
    const modelSubmit = vi.fn();
    view.result.current.modelSubmitRef.current = modelSubmit;
    (surface.input!.submit as () => void)();
    expect(modelSubmit).toHaveBeenCalledTimes(1);
  });

  it('regression: the model submit is handed the draft store\'s CURRENT line, not the composer\'s stale render (the `//` escape sets the box then submits in one tick)', () => {
    const { view } = mount({ prompt: '//hello' });
    const modelSubmit = vi.fn();
    view.result.current.modelSubmitRef.current = modelSubmit;
    const store = surface.input!.draftStore as { set: (text: string) => void };
    act(() => { store.set('/hello'); (surface.input!.submit as () => void)(); });
    expect(modelSubmit).toHaveBeenCalledWith('/hello');
  });

  it('regression: command rows are written to the board\'s timeline, through the CURRENT appendTimeline', async () => {
    const { appendTimeline } = mount();
    const port = surface.input!.persistence as { sendMessages: (id: number, rows: unknown[]) => Promise<unknown> };
    await act(async () => {
      await port.sendMessages(CANVAS_COMMAND_CHAT_ID, [{
        role: 'user', content: '/help', metadata: JSON.stringify({ composerCommand: 'input', jobId: 'j1' }), eventKey: 'k1',
      }]);
    });
    expect(appendTimeline).toHaveBeenCalledWith('user', '/help', { composerCommand: { kind: 'input', jobId: 'j1' } }, 'k1');
  });

  it('seeds the prompt when no board composer is registered to take the text', () => {
    const { setPrompt } = mount();
    (surface.input!.seed as (text: string) => void)('/starter-kit ');
    expect(setPrompt).toHaveBeenCalledWith('/starter-kit ');
  });
});
