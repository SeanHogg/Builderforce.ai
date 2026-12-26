import { describe, expect, it, vi } from 'vitest';
import { bfiChunks, REUSED_PREFIX_USAGE_KEY, type BfiCrashes } from './bfiChunks';
import type { BfiEngineInstance } from './bfiEngine';

/** A fake engine whose `chat` lets the test drive chunks and settle the call. */
function fakeEngine() {
  const seen: { signal?: AbortSignal; push?: (json: string) => void } = {};
  let settle!: { resolve: (final: string) => void; reject: (e: unknown) => void };
  const engine = {
    chat: (_req: string, onChunk: (json: string) => void, signal?: AbortSignal) => {
      seen.push = onChunk;
      if (signal) seen.signal = signal;
      return new Promise<string>((resolve, reject) => (settle = { resolve, reject }));
    },
  } as unknown as BfiEngineInstance;
  return { engine, seen, settle: () => settle };
}

describe('bfiChunks', () => {
  it('yields each chunk, then the closing chunk carrying the finish reason', async () => {
    const { engine, seen, settle } = fakeEngine();
    const crashes: BfiCrashes = new Set();
    const out: unknown[] = [];
    const run = (async () => {
      for await (const c of bfiChunks(engine, '{}', undefined, (e) => e, crashes)) out.push(c);
    })();
    seen.push!(JSON.stringify({ choices: [{ index: 0, delta: { content: 'hi' } }] }));
    settle().resolve(JSON.stringify({ model: 'm', choices: [{ finish_reason: 'stop' }], usage: { total_tokens: 3 } }));
    await run;
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ choices: [{ finish_reason: 'stop' }], usage: { total_tokens: 3 } });
    expect(crashes.size).toBe(0);
  });

  it('regression: a consumer that stops early aborts the engine and clears its crash trap', async () => {
    const { engine, seen } = fakeEngine();
    const crashes: BfiCrashes = new Set();
    const it = bfiChunks(engine, '{}', undefined, (e) => e, crashes);
    const first = it.next();
    seen.push!(JSON.stringify({ choices: [] }));
    await first;
    await it.return(undefined);
    expect(seen.signal?.aborted).toBe(true);
    expect(crashes.size).toBe(0);
  });

  it('regression: a wasm trap announced through `crashes` ends the stream with that error', async () => {
    const { engine } = fakeEngine();
    const crashes: BfiCrashes = new Set();
    const run = (async () => {
      for await (const _ of bfiChunks(engine, '{}', undefined, (e) => e, crashes)) void _;
    })();
    for (const onCrash of crashes) onCrash(new Error('trap'));
    await expect(run).rejects.toThrow('trap');
    expect(crashes.size).toBe(0);
  });

  it('regression: an engine failure is mapped, and an aborted request reports the abort reason', async () => {
    const mapped = fakeEngine();
    const run = (async () => {
      for await (const _ of bfiChunks(mapped.engine, '{}', undefined, () => new Error('mapped'), new Set())) void _;
    })();
    mapped.settle().reject(new Error('raw'));
    await expect(run).rejects.toThrow('mapped');

    const ctrl = new AbortController();
    const aborted = fakeEngine();
    const run2 = (async () => {
      for await (const _ of bfiChunks(aborted.engine, '{}', ctrl.signal, vi.fn(), new Set())) void _;
    })();
    ctrl.abort();
    aborted.settle().reject(new Error('cancelled inside engine'));
    await expect(run2).rejects.toBeDefined();
  });
});

describe('bfiChunks crash path', () => {
  it('regression: a crash arriving after the request was aborted ends with the abort reason', async () => {
    const { engine } = fakeEngine();
    const crashes: BfiCrashes = new Set();
    const ctrl = new AbortController();
    const reason = new Error('user stopped');
    const mapError = vi.fn((e: unknown) => e);
    const run = (async () => {
      for await (const _ of bfiChunks(engine, '{}', ctrl.signal, mapError, crashes)) void _;
    })();
    ctrl.abort(reason);
    for (const onCrash of crashes) onCrash(new Error('trap'));
    await expect(run).rejects.toBe(reason);
    expect(mapError).not.toHaveBeenCalled();
  });

  it('regression: a crash maps through mapError (trapped / gpuGone mapping), not raw', async () => {
    const { engine } = fakeEngine();
    const crashes: BfiCrashes = new Set();
    const mapError = vi.fn(() => new Error('bfi_engine_crashed: mapped'));
    const run = (async () => {
      for await (const _ of bfiChunks(engine, '{}', undefined, mapError, crashes)) void _;
    })();
    const raw = new Error('RuntimeError: unreachable');
    for (const onCrash of crashes) onCrash(raw);
    await expect(run).rejects.toThrow('bfi_engine_crashed: mapped');
    expect(mapError).toHaveBeenCalledWith(raw);
  });

  it("regression: the engine's reusedPrefixTokens reaches the closing chunk's usage (and only then)", async () => {
    const { engine, settle } = fakeEngine();
    const out: unknown[] = [];
    const run = (async () => {
      for await (const c of bfiChunks(engine, '{}', undefined, (e) => e, new Set())) out.push(c);
    })();
    settle().resolve(JSON.stringify({ choices: [{ finish_reason: 'stop' }], usage: { prompt_tokens: 9 }, reusedPrefixTokens: 7 }));
    await run;
    expect(out[0]).toMatchObject({ usage: { prompt_tokens: 9, [REUSED_PREFIX_USAGE_KEY]: 7 } });
  });

  it('a result without the reuse field leaves usage untouched', async () => {
    const { engine, settle } = fakeEngine();
    const out: unknown[] = [];
    const run = (async () => {
      for await (const c of bfiChunks(engine, '{}', undefined, (e) => e, new Set())) out.push(c);
    })();
    settle().resolve(JSON.stringify({ choices: [{ finish_reason: 'stop' }], usage: { prompt_tokens: 9 } }));
    await run;
    expect((out[0] as { usage: Record<string, unknown> }).usage).toEqual({ prompt_tokens: 9 });
  });
});

it.each([true, false, undefined])('regression: reports prompt_folded=%s only once for folded completions without chat text', async (folded) => {
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    const { engine, seen, settle } = fakeEngine();
    const run = (async () => {
      for await (const chunk of bfiChunks(engine, '{}', undefined, (e) => e, new Set())) void chunk;
    })();
    const result = JSON.stringify({ prompt_folded: folded, choices: [{ finish_reason: 'stop', message: { content: 'private' } }] });
    seen.push!(result);
    settle().resolve(result);
    await run;
    expect(log.mock.calls).toEqual(folded ? [['[bfi] prompt_folded=true']] : []);
  } finally {
    log.mockRestore();
  }
});

it('regression: malformed engine responses report failures without chat text', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const { engine, seen, settle } = fakeEngine();
    const run = (async () => {
      for await (const chunk of bfiChunks(engine, '{}', undefined, (e) => e, new Set())) void chunk;
    })();
    seen.push!('private text');
    settle().resolve('private text');
    await run;
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private');
  } finally {
    warn.mockRestore();
  }
});
