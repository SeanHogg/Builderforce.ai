// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const persistence = { sendMessages: vi.fn(async () => []) };
const report = vi.fn();

vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: (input: unknown) => report(input) }));

const registered: Record<string, (args: Record<string, string | string[]>) => Promise<unknown>> = {};
vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  useComposerCommandContributions: () => ({ executors: registered, environments: [] }),
}));

import { createComposerCommandRegistry } from '@seanhogg/builderforce-brain-embedded';
import { useWebComposerHost } from './useWebComposerHost';

// The surface computes the registry once and hands it to the host (`useSurfaceComposerCommands`).
const registry = createComposerCommandRegistry(
  [{ id: 'starter-kit', syntax: '/starter-kit <kit>', args: [{ name: 'kit', required: true }], example: '/starter-kit react-node' }],
  { describe: (id: string) => id },
);

describe('useWebComposerHost', () => {
  it('answers a typed command as an acknowledged job and records the reply as the next row of that chat', async () => {
    persistence.sendMessages.mockClear();
    registered['starter-kit'] = async () => ({ kind: 'text', tone: 'info', lines: ['done'] });
    const { result } = renderHook(() => useWebComposerHost({ registry, persistence }));
    const frames: unknown[] = [];
    result.current.onReply((frame) => frames.push(frame));

    const ack = await result.current.input({ text: '/starter-kit react-node', chatId: 8, jobId: 'job-1' });

    expect(ack).toEqual({ handled: true, jobId: 'job-1' });
    await waitFor(() => expect(persistence.sendMessages).toHaveBeenCalledTimes(1));
    const [chatId, rows] = persistence.sendMessages.mock.calls[0] as unknown as [number, Array<{ role: string }>];
    expect(chatId).toBe(8);
    expect(rows[0]?.role).toBe('assistant');
    await waitFor(() => expect(frames).toHaveLength(1));
    expect(frames[0]).toMatchObject({ jobId: 'job-1', recorded: true });
  });

  it('regression: it records through the persistence it is handed and needs no BrainProvider (the canvas renders without one)', async () => {
    persistence.sendMessages.mockClear();
    registered['starter-kit'] = async () => ({ kind: 'text', tone: 'info', lines: ['done'] });
    // No `BrainProvider` wraps this hook and `useBrainConfig` is the real one: reading it would throw.
    expect(() => renderHook(() => useWebComposerHost({ registry, persistence }))).not.toThrow();
    const { result } = renderHook(() => useWebComposerHost({ registry, persistence }));
    await result.current.input({ text: '/starter-kit react-node', chatId: 3, jobId: 'job-np' });
    await waitFor(() => expect(persistence.sendMessages).toHaveBeenCalledTimes(1));
  });

  it('says a line that is not a command is not handled, so the chat sends it as usual', async () => {
    const { result } = renderHook(() => useWebComposerHost({ registry, persistence }));
    await expect(result.current.input({ text: 'hello there', chatId: 8 })).resolves.toEqual({ handled: false });
  });

  it('a command that throws is answered as an error reply, never swallowed', async () => {
    persistence.sendMessages.mockClear();
    registered['starter-kit'] = async () => { throw new Error('disk full'); };
    const { result } = renderHook(() => useWebComposerHost({ registry, persistence }));
    const frames: Array<{ reply: { tone?: string; lines?: string[] } }> = [];
    result.current.onReply((frame) => frames.push(frame as never));

    await result.current.input({ text: '/starter-kit react-node', chatId: 8, jobId: 'job-2' });

    await waitFor(() => expect(frames).toHaveLength(1));
    expect(frames[0]?.reply.tone).toBe('error');
    expect(frames[0]?.reply.lines?.join(' ')).toContain('disk full');
  });

  it('a reply that could not be recorded is reported and shown by the surface instead', async () => {
    persistence.sendMessages.mockRejectedValueOnce(new Error('offline'));
    registered['starter-kit'] = async () => ({ kind: 'text', tone: 'info', lines: ['done'] });
    const { result } = renderHook(() => useWebComposerHost({ registry, persistence }));
    const frames: unknown[] = [];
    result.current.onReply((frame) => frames.push(frame));

    await result.current.input({ text: '/starter-kit react-node', chatId: 8, jobId: 'job-3' });

    await waitFor(() => expect(frames).toHaveLength(1));
    expect(frames[0]).toMatchObject({ jobId: 'job-3', recorded: false });
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ title: 'ComposerCommandFailed', message: expect.stringContaining('offline') }));
  });
});
