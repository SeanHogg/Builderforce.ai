import { describe, expect, it } from 'vitest';
import type { ChatCompletionsRequest, PageEngine } from '../../pageEngines/types';
import { withPrefixCache } from './backendCache';
import { createPrefixStore } from './prefixStore';
import type { KvState, KvStatePort } from './types';

type Message = { role: string; content: string };
const ask = (q: string): ChatCompletionsRequest => ({ messages: [{ role: 'user', content: q }] });

/** An engine whose KV port logs every call and whose stream holds until `gate` opens. */
function loggingEngine(options: { restoreThrows?: boolean; withReset?: boolean } = {}) {
  const log: string[] = [];
  let last: number[] = [];
  let gate: Promise<void> = Promise.resolve();
  const kv: KvStatePort = {
    compatibility: () => ({ modelId: 'm', weightsHash: 'w', tokenizerId: 't', positionalConfig: 'p', attentionConfig: 'a' }),
    tokenize: (body) => {
      const text = (body.messages as Message[]).map((m) => m.content).join('|');
      log.push(`tokenize:${text}`);
      last = Array.from(text, (c) => c.charCodeAt(0));
      return last;
    },
    snapshot: async (upTo): Promise<KvState> => {
      log.push(`snapshot:${upTo}`);
      return { tokens: last.slice(0, upTo), data: null, bytes: upTo };
    },
    restore: async () => {
      log.push('restore');
      if (options.restoreThrows) throw new Error('half restored');
    },
    ...(options.withReset ? { reset: () => void log.push('reset') } : {}),
  };
  const engine: PageEngine = {
    runtime: 'bfi',
    baseUrl: 'http://bfi.local',
    kv,
    probe: async () => null,
    invalidate: () => {},
    chatCompletions: async (body) => {
      const text = (body.messages as Message[]).map((m) => m.content).join('|');
      return (async function* () {
        log.push(`start:${text}`);
        await gate;
        log.push(`end:${text}`);
        yield { choices: [{ index: 0, delta: { content: 'a' }, finish_reason: null }] };
      })();
    },
  };
  return {
    engine,
    log,
    hold: () => {
      let open!: () => void;
      gate = new Promise<void>((resolve) => (open = resolve));
      return open;
    },
  };
}

const drain = async (chunks: AsyncIterable<unknown>): Promise<void> => {
  for await (const _ of chunks) void _;
};

describe('withPrefixCache serialises KV state per engine', () => {
  it('regression: a second chat does not tokenize/restore until the first has snapshotted', async () => {
    const fake = loggingEngine();
    const open = fake.hold();
    const cached = withPrefixCache(fake.engine, { store: createPrefixStore() });

    const first = cached.chatCompletions(ask('one'));
    const second = cached.chatCompletions(ask('two'));
    const firstStream = await first;
    const firstDone = drain(firstStream);
    await new Promise((r) => setTimeout(r, 10));
    // The second chat is parked behind the first: it has not touched the KV port.
    expect(fake.log.some((l) => l.startsWith('tokenize:two'))).toBe(false);

    open();
    await firstDone;
    await drain(await second);
    const snapshotOne = fake.log.findIndex((l) => l.startsWith('snapshot'));
    const tokenizeTwo = fake.log.findIndex((l) => l.startsWith('tokenize:two'));
    expect(snapshotOne).toBeGreaterThan(-1);
    expect(tokenizeTwo).toBeGreaterThan(snapshotOne);
  });

  it('regression: the queue is released when the consumer stops early, so a later chat is not stuck', async () => {
    const fake = loggingEngine();
    const cached = withPrefixCache(fake.engine, { store: createPrefixStore() });
    const iterator = (await cached.chatCompletions(ask('one')))[Symbol.asyncIterator]();
    await iterator.next();
    await iterator.return?.();
    await drain(await cached.chatCompletions(ask('two')));
    expect(fake.log).toContain('end:two');
  });

  it('regression: a restore that throws resets the engine KV and decodes without reuse', async () => {
    const fake = loggingEngine({ restoreThrows: true, withReset: true });
    const reports: string[] = [];
    const reuse: number[] = [];
    const cached = withPrefixCache(fake.engine, { store: createPrefixStore(), report: (m) => reports.push(m), onReuse: (n) => reuse.push(n) });
    await drain(await cached.chatCompletions(ask('same prompt'))); // stores the state
    await drain(await cached.chatCompletions(ask('same prompt'))); // hits, restore throws
    expect(fake.log).toContain('reset');
    expect(fake.log.indexOf('reset')).toBeGreaterThan(fake.log.indexOf('restore'));
    expect(fake.log.indexOf('reset')).toBeLessThan(fake.log.lastIndexOf('start:same prompt'));
    expect(reuse).toEqual([0, 0]);
    expect(reports.some((m) => m.includes('half restored'))).toBe(true);
  });
});
