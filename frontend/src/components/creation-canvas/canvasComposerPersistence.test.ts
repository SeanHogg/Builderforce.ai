import { describe, expect, it, vi } from 'vitest';
import { composerCommandMetadata, type ComposerCommandRow } from '@seanhogg/builderforce-brain-embedded';
import { CANVAS_COMMAND_CHAT_ID, canvasComposerPersistence } from './canvasComposerPersistence';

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

  it('refuses a row that is not a command row: the timeline\'s other rows belong to the turn\'s own persistence', async () => {
    const appendTimeline = vi.fn(() => 'id');
    const port = canvasComposerPersistence(appendTimeline);
    await expect(port.sendMessages(CANVAS_COMMAND_CHAT_ID, [{ role: 'user', content: 'hello', metadata: null } as Row])).rejects.toThrow(/command rows/);
    expect(appendTimeline).not.toHaveBeenCalled();
  });
});
