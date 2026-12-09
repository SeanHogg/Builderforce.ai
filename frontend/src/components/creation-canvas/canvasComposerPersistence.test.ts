import { describe, expect, it, vi } from 'vitest';
import { composerCommandMetadata, type ComposerCommandRow } from '@seanhogg/builderforce-brain-embedded';
import { CANVAS_COMMAND_CHAT_ID, NON_COMMAND_ROW_CODE, canvasComposerPersistence } from './canvasComposerPersistence';

type Row = Parameters<ReturnType<typeof canvasComposerPersistence>['sendMessages']>[1][number];

const row = (over: Partial<ComposerCommandRow> & { role: 'user' | 'assistant'; content: string; eventKey?: string }): Row => {
  const { role, content, eventKey, ...mark } = over;
  return { role, content, metadata: composerCommandMetadata({ kind: 'input', ...mark } as ComposerCommandRow), ...(eventKey ? { eventKey } : {}) } as Row;
};

describe('canvasComposerPersistence', () => {
  it('regression: a command line and its reply are written to the session timeline, marked as command rows, under their event keys', async () => {
    const appendTimeline = vi.fn(() => 'id');
    const port = canvasComposerPersistence(appendTimeline);
    const saved = await port.sendMessages(CANVAS_COMMAND_CHAT_ID, [
      row({ role: 'user', content: '/starter-kit react-node', kind: 'input', jobId: 'j1', eventKey: 'k-in' }),
      row({ role: 'assistant', content: 'Added', kind: 'reply', jobId: 'j1', reply: { kind: 'text', tone: 'info', lines: ['Added'] }, eventKey: 'k-out' }),
    ]);
    expect(appendTimeline).toHaveBeenNthCalledWith(1, 'user', '/starter-kit react-node', { composerCommand: { kind: 'input', jobId: 'j1' } }, 'k-in');
    expect(appendTimeline).toHaveBeenNthCalledWith(
      2, 'assistant', 'Added',
      { composerCommand: { kind: 'reply', jobId: 'j1', reply: { kind: 'text', tone: 'info', lines: ['Added'] } } }, 'k-out',
    );
    expect(saved).toHaveLength(2);
    expect(saved[0]!.role).toBe('user');
  });

  it('regression: the reply row keeps its readable text as `content` (lines joined) next to its structured reply, so a stripped reply still has a meaningful fallback', async () => {
    const appendTimeline = vi.fn(() => 'id');
    const port = canvasComposerPersistence(appendTimeline);
    const content = ['Added the React starter app.', 'Open it from the board.'].join('\n');
    await port.sendMessages(CANVAS_COMMAND_CHAT_ID, [
      row({ role: 'assistant', content, kind: 'reply', jobId: 'j1', reply: { kind: 'text', tone: 'info', lines: content.split('\n') }, eventKey: 'k-out' }),
    ]);
    expect(appendTimeline).toHaveBeenCalledWith('assistant', content, expect.anything(), 'k-out');
  });

  it('regression: a refused non-command row fails with a diagnostic code, not English copy for a person', async () => {
    const port = canvasComposerPersistence(vi.fn(() => 'id'));
    await expect(port.sendMessages(CANVAS_COMMAND_CHAT_ID, [{ role: 'user', content: 'hello' } as Row])).rejects.toMatchObject({ code: NON_COMMAND_ROW_CODE });
  });

  it('refuses a row that is not a command row: the timeline\'s other rows belong to the turn\'s own persistence', async () => {
    const appendTimeline = vi.fn(() => 'id');
    const port = canvasComposerPersistence(appendTimeline);
    await expect(port.sendMessages(CANVAS_COMMAND_CHAT_ID, [{ role: 'user', content: 'hello' } as Row])).rejects.toThrow(/command rows/);
    expect(appendTimeline).not.toHaveBeenCalled();
  });
});
