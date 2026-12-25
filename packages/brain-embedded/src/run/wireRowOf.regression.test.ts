/**
 * `wireRowOf` keeps a row's wire shape per row (the agent's `rowMemo`): the SAME object while the row is unchanged (the window
 * fit's `packMemo` recognises a packed history by identity), and a rebuilt one when a field `toStreamMessage` reads is replaced.
 */
import { describe, expect, it } from 'vitest';
import type { RunMessage } from '@builderforce/agent-run';
import { toStreamMessage, wireRowOf } from './modelTransport';

describe('wireRowOf', () => {
  it('regression: an unchanged row returns the same wire object, request after request', () => {
    const rows: RunMessage[] = [
      { role: 'user', content: 'fix it' },
      { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a.ts"}' }] },
      { role: 'tool', content: 'export const a = 1;', toolCallId: 'c1' },
    ];
    const first = rows.map(wireRowOf);
    for (let turn = 0; turn < 3; turn += 1) rows.forEach((row, i) => expect(wireRowOf(row)).toBe(first[i]));
  });

  it('regression: a replaced role rebuilds the wire row', () => {
    const row: RunMessage = { role: 'user', content: 'context the surface added' };
    const before = wireRowOf(row);
    row.role = 'assistant';
    const after = wireRowOf(row);
    expect(after).not.toBe(before);
    expect(after).toEqual(toStreamMessage(row));
    expect(after.role).toBe('assistant');
  });

  it('regression: a replaced toolCallId rebuilds the wire row', () => {
    const row: RunMessage = { role: 'tool', content: 'ok', toolCallId: 'first' };
    const before = wireRowOf(row);
    row.toolCallId = 'second';
    const after = wireRowOf(row);
    expect(after).not.toBe(before);
    expect(after).toEqual(toStreamMessage(row));
    expect((after as { tool_call_id?: string }).tool_call_id).toBe('second');
  });
});
