import { describe, expect, it, vi } from 'vitest';
import { createComposerCommandRegistry } from './registry';
import { createLocalComposerHost } from './localHost';
import { handleComposerInput, type ComposerCommandExecutor, type ComposerDispatchText } from './dispatch';
import { parseComposerCommandRow } from '../composerCommandRows';
import type { ComposerJobReply, ComposerReply } from './reply';
import type { ReplyRow } from './replyRow';

const text: ComposerDispatchText = {
  unavailable: (id, reason) => `/${id} unavailable: ${reason}`,
  invalid: (id) => `/${id} was not run:`,
  problem: (p) => p.code,
  failed: (id, message) => `/${id} failed: ${message}`,
};
const registry = createComposerCommandRegistry(
  [{ id: 'ping', syntax: '/ping', args: [], example: '/ping' }],
  { describe: (id) => `describe ${id}` },
);
const pong: ComposerReply = { kind: 'text', tone: 'info', lines: ['pong'] };

function setup(executor: ComposerCommandExecutor = async () => pong) {
  const recorded: Array<{ chatId: number; row: ReplyRow }> = [];
  const report = vi.fn();
  const host = createLocalComposerHost({
    registry: () => registry,
    executors: () => ({ ping: executor }),
    text,
    record: async (chatId, row) => { recorded.push({ chatId, row }); },
    newJobId: () => 'job-1',
    report,
  });
  const frames: ComposerJobReply[] = [];
  host.onReply((frame) => frames.push(frame));
  return { host, frames, recorded, report };
}

describe('createLocalComposerHost', () => {
  it('answers an ordinary message as not handled and runs nothing', async () => {
    const { host, frames } = setup();
    expect(await host.input({ text: 'make the button blue', chatId: 1 })).toEqual({ handled: false });
    expect(frames).toEqual([]);
  });

  it('returns an escaped line with one slash removed', async () => {
    const { host } = setup();
    expect(await host.input({ text: '//help me' })).toEqual({ handled: false, text: '/help me' });
  });

  it('acknowledges a command with its job id, then records the reply row and pushes the reply', async () => {
    const { host, frames, recorded } = setup();
    expect(await host.input({ text: '/ping', chatId: 4, jobId: 'run-9' })).toEqual({ handled: true, jobId: 'run-9' });
    await vi.waitFor(() => expect(frames).toEqual([{ jobId: 'run-9', reply: pong, recorded: true }]));
    expect(recorded[0]!.chatId).toBe(4);
    expect(parseComposerCommandRow(recorded[0]!.row)).toMatchObject({ kind: 'reply', jobId: 'run-9' });
  });

  it('mints a job id when the request carries none', async () => {
    const { host } = setup();
    expect(await host.input({ text: '/ping' })).toEqual({ handled: true, jobId: 'job-1' });
  });

  it('reports an executor failure in the reply, never silently', async () => {
    const { host, frames } = setup(async () => { throw new Error('boom'); });
    await host.input({ text: '/ping', chatId: 1, jobId: 'j' });
    await vi.waitFor(() => expect(frames).toHaveLength(1));
    expect(frames[0]!.reply).toEqual({ kind: 'text', tone: 'error', lines: ['/ping failed: boom'] });
  });

  it('a failing listener is reported and does not stop the others', async () => {
    const { host, frames, report } = setup();
    host.onReply(() => { throw new Error('listener down'); });
    await host.input({ text: '/ping', chatId: 1, jobId: 'j' });
    await vi.waitFor(() => expect(frames).toHaveLength(1));
    expect(report).toHaveBeenCalledWith(expect.stringContaining('listener down'));
  });

  it('unsubscribed listeners get nothing', async () => {
    const { host } = setup();
    const seen: ComposerJobReply[] = [];
    const off = host.onReply((frame) => seen.push(frame));
    off();
    await host.input({ text: '/ping', chatId: 1, jobId: 'j' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(seen).toEqual([]);
  });

  it('regression: the in-page host answers the same reply the shared dispatch computes for that line', async () => {
    const { host, frames } = setup();
    const direct = await handleComposerInput('/ping', { registry, text, executors: { ping: async () => pong } });
    await host.input({ text: '/ping', chatId: 1, jobId: 'j' });
    await vi.waitFor(() => expect(frames).toHaveLength(1));
    expect(direct).toEqual({ handled: true, reply: frames[0]!.reply });
  });

  it('regression: an executor is handed the surface signal as context.signal, and aborting it reaches a running command', async () => {
    const lifetime = new AbortController();
    let seen: AbortSignal | undefined;
    const host = createLocalComposerHost({
      registry: () => registry,
      executors: () => ({
        ping: async (_args, context) => {
          seen = context?.signal;
          await new Promise<void>((resolve) => context?.signal?.addEventListener('abort', () => resolve()));
          return pong;
        },
      }),
      text,
      signal: () => lifetime.signal,
      record: async () => undefined,
    });
    await host.input({ text: '/ping', chatId: 1, jobId: 'j' });
    await vi.waitFor(() => expect(seen).toBe(lifetime.signal));
    expect(seen!.aborted).toBe(false);
    lifetime.abort();
    expect(seen!.aborted).toBe(true);
  });

  it('a host with no signal hands executors no context (existing executors are unchanged)', async () => {
    const executor = vi.fn(async () => pong);
    const { host, frames } = setup(executor);
    await host.input({ text: '/ping', chatId: 1, jobId: 'j' });
    await vi.waitFor(() => expect(frames).toHaveLength(1));
    expect(executor).toHaveBeenCalledWith({});
  });
});
