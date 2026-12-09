import { describe, expect, it, vi } from 'vitest';
import { isComposerCommandMessage, parseComposerCommandRow } from '../composerCommandRows';
import { transcriptSeedOf } from '../transcriptSeed';
import type { BrainMessage } from '../types';
import type { ComposerInputResult } from './reply';
import { runCommandLine, type CommandRow, type CommandRunPorts } from './runLine';
import { CommandRuns } from './runStore';

/** The chat's journal: rows appended in order, read back whole (what a reload does). */
function fakeChat() {
  const rows: BrainMessage[] = [];
  const append = (batch: ReadonlyArray<{ role: string; content: string; metadata: string }>) => {
    for (const row of batch) rows.push({ id: rows.length + 1, role: row.role, content: row.content, metadata: row.metadata, seq: rows.length + 1, createdAt: '' });
  };
  return { rows, append };
}

function setup(ask: (request: { text: string; chatId: number; jobId: string }, chat: BrainMessage[]) => Promise<ComposerInputResult>) {
  const chat = fakeChat();
  const runs = new CommandRuns();
  const order: string[] = [];
  const ports: CommandRunPorts = {
    record: async (batch: CommandRow[]) => { order.push('record'); chat.append(batch); return 42; },
    ask: async (request) => { order.push('ask'); return ask(request, [...chat.rows]); },
    runs,
    newRunId: () => 'run-1',
  };
  return { chat, runs, order, ports };
}

describe('runCommandLine', () => {
  it('regression: the typed line is in the transcript BEFORE the host answers, shown as running, and the host is told the chat and job', async () => {
    const seen: { rowsAtAsk: BrainMessage[]; pendingAtAsk: boolean; request: unknown }[] = [];
    let ctx!: ReturnType<typeof setup>;
    ctx = setup(async (request, rows) => {
      seen.push({ rowsAtAsk: rows, pendingAtAsk: ctx.runs.snapshot().pending.has('run-1'), request });
      return { handled: true, jobId: 'run-1' };
    });

    expect(await runCommandLine('/launch', ctx.ports)).toEqual({ kind: 'started' });

    expect(ctx.order).toEqual(['record', 'ask']);
    expect(seen[0]!.rowsAtAsk.map((row) => [row.role, row.content])).toEqual([['user', '/launch']]);
    expect(seen[0]!.pendingAtAsk).toBe(true);
    expect(seen[0]!.request).toEqual({ text: '/launch', chatId: 42, jobId: 'run-1' });
    expect(parseComposerCommandRow(seen[0]!.rowsAtAsk[0]!)).toMatchObject({ kind: 'input', jobId: 'run-1' });
    // The panel writes only the line; the reply row is the host's, and the run stays pending until its frame.
    expect(ctx.chat.rows).toHaveLength(1);
    expect(ctx.runs.snapshot().pending.has('run-1')).toBe(true);
  });

  it('regression: a request the host refuses abandons the run and reports the error, so the caller gives the line back', async () => {
    const ctx = setup(async () => { throw new Error('no host'); });
    expect(await runCommandLine('/launch', ctx.ports)).toEqual({ kind: 'refused', error: 'no host' });
    expect(ctx.runs.snapshot().pending.has('run-1')).toBe(false);
  });

  it('regression: refused, then retried, leaves exactly one input row — the retry re-asks under the first row\'s id', async () => {
    let attempt = 0;
    const requests: unknown[] = [];
    const ctx = setup(async (request) => {
      requests.push(request);
      if (++attempt === 1) throw new Error('no host');
      return { handled: true, jobId: request.jobId };
    });
    const refused = new Map();
    expect(await runCommandLine('/launch', ctx.ports, refused)).toEqual({ kind: 'refused', error: 'no host' });
    expect(await runCommandLine('/launch', ctx.ports, refused)).toEqual({ kind: 'started' });
    expect(ctx.chat.rows.filter(isComposerCommandMessage)).toHaveLength(1);
    expect(requests).toEqual([
      { text: '/launch', chatId: 42, jobId: 'run-1' },
      { text: '/launch', chatId: 42, jobId: 'run-1' },
    ]);
    expect(ctx.runs.snapshot().pending.has('run-1')).toBe(true); // running again, not interrupted
    expect(refused.size).toBe(0);
  });

  it('a host that says the line is not a command abandons the run and reports the escape text', async () => {
    const ctx = setup(async () => ({ handled: false, text: '/help me' }));
    expect(await runCommandLine('/help me', ctx.ports)).toEqual({ kind: 'notCommand', text: '/help me' });
    expect(ctx.runs.snapshot().pending.has('run-1')).toBe(false);
  });

  it('a line that cannot be recorded asks the host nothing', async () => {
    const ctx = setup(async () => ({ handled: true, jobId: 'x' }));
    ctx.ports.record = async () => { throw new Error('journal locked'); };
    const ask = vi.spyOn(ctx.ports, 'ask');
    expect(await runCommandLine('/launch', ctx.ports)).toEqual({ kind: 'unrecorded', error: 'journal locked' });
    expect(ask).not.toHaveBeenCalled();
    expect(ctx.runs.snapshot().pending.has('run-1')).toBe(false);
  });
});

describe('persisted command entries', () => {
  /** What the journal holds after a command ran: the panel's input row, and the HOST's reply row (as `replyRowOf` writes it). */
  async function ranChat() {
    const ctx = setup(async () => ({ handled: true, jobId: 'run-1' }));
    ctx.chat.append([{ role: 'user', content: 'hello', metadata: '{}' }]);
    await runCommandLine('/launch', ctx.ports);
    ctx.chat.append([{
      role: 'assistant',
      content: 'Started app\nhttps://127.0.0.1:1/',
      metadata: JSON.stringify({ composerCommand: 'reply', jobId: 'run-1', reply: { kind: 'text', tone: 'info', lines: ['Started app'] } }),
    }]);
    ctx.chat.append([{ role: 'assistant', content: 'hi', metadata: '{}' }]);
    return ctx.chat.rows;
  }

  it('regression: a command entry survives a reload — re-read from the store, line and reply intact', async () => {
    const reloaded: BrainMessage[] = JSON.parse(JSON.stringify(await ranChat()));
    const entries = reloaded.filter(isComposerCommandMessage);
    expect(entries.map((row) => [row.role, row.content])).toEqual([['user', '/launch'], ['assistant', 'Started app\nhttps://127.0.0.1:1/']]);
    expect(parseComposerCommandRow(entries[1]!)).toMatchObject({ kind: 'reply', jobId: 'run-1' });
  });

  it('regression: command entries are never in what is sent to the model', async () => {
    const seed = transcriptSeedOf(await ranChat()).messages;
    expect(seed.map((message) => message.content)).toEqual(['hello', 'hi']);
    expect(JSON.stringify(seed)).not.toContain('/launch');
    expect(JSON.stringify(seed)).not.toContain('Started app');
  });
});
