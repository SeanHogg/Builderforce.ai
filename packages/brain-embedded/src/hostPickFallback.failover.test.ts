import { describe, expect, it, vi } from 'vitest';
import { pickThenAuto, type ModelFallbackEvent } from './hostPickFallback';
import { TransportError } from './streamErrors';
import { createModelFallbackChannel } from './modelFallback';
import type { StreamChatResult } from './streamChatCompletion';

const ok = (text: string) => ({ text, toolCalls: [] }) as unknown as StreamChatResult;
const fail = () => Promise.reject(new TransportError('down'));

describe('regression: pickThenAuto honours the funding failover policy (PRD 51 D3)', () => {
  it('mode none stops the turn instead of answering with Auto', async () => {
    const fallback = vi.fn(async () => ok('auto'));
    await expect(pickThenAuto(fail, fallback, {}, undefined, { from: 'or/a', local: false, policy: { mode: 'none', candidates: [], notify: false } })).rejects.toBeInstanceOf(TransportError);
    expect(fallback).not.toHaveBeenCalled();
  });

  it('internal answers with Auto and reports a silent (notify: false) event', async () => {
    const events: ModelFallbackEvent[] = [];
    const out = await pickThenAuto(fail, async () => ok('auto'), {}, undefined, { from: 'plan/m', local: false, policy: { mode: 'internal', candidates: [], notify: false }, onFallback: (e) => events.push(e) });
    expect(out.text).toBe('auto');
    expect(events).toEqual([expect.objectContaining({ from: 'plan/m', notify: false })]);
  });

  it('auto-select tries the candidates in order and names the model that answered', async () => {
    const events: ModelFallbackEvent[] = [];
    const via = vi.fn(async (model: string) => (model === 'b' ? Promise.reject(new TransportError('down')) : ok(model)));
    const out = await pickThenAuto(fail, async () => ok('auto'), {}, undefined, { from: 'a', local: false, policy: { mode: 'auto-select', candidates: ['a', 'b', 'c'], notify: true }, viaModel: via, onFallback: (e) => events.push(e) });
    expect(out.text).toBe('c');
    expect(via.mock.calls.map((c) => c[0])).toEqual(['b', 'c']);
    expect(events).toEqual([expect.objectContaining({ from: 'a', to: 'c', code: 'FAILED_OVER', notify: true })]);
  });

  it('auto-select rethrows the last failure when every candidate fails', async () => {
    await expect(pickThenAuto(fail, async () => ok('auto'), {}, undefined, { from: 'a', local: false, policy: { mode: 'auto-select', candidates: ['b'], notify: true }, viaModel: fail })).rejects.toBeInstanceOf(TransportError);
  });

  it('a device pick is never governed by the policy', async () => {
    const out = await pickThenAuto(() => Promise.reject(new Error('engine')), async () => ok('auto'), {}, undefined, { from: 'local/x', local: true, policy: { mode: 'none', candidates: [], notify: false } });
    expect(out.text).toBe('auto');
  });
});

describe('regression: the fallback channel does not show a silent event', () => {
  it('records it instead and keeps latest() empty', () => {
    const recorded: ModelFallbackEvent[] = [];
    const channel = createModelFallbackChannel({ recordSilent: (e) => recorded.push(e) });
    channel.report({ from: 'plan/m', reason: 'x', notify: false });
    expect(channel.latest()).toBeNull();
    expect(recorded).toHaveLength(1);
    channel.report({ from: 'or/a', reason: 'x', to: 'or/b', code: 'FAILED_OVER', notify: true });
    expect(channel.latest()?.to).toBe('or/b');
  });
});
