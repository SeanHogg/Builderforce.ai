import { expect, it, vi } from 'vitest';
import { applyPlan, type ConversionHandlerStore } from './apply';
import { documentHash } from './documentHash';
import { takeUnsafeHandlersOffline } from './publishSync';
import type { ClassifiedRoute, ConversionAuthor, ConversionOutcome } from './types';

vi.mock('./service', () => ({}));
vi.mock('./collections', () => ({}));

const sample = { method: 'GET', path: '/report', query: {}, body: {} };
const handlerName = 'srv-report';
const route = (outcome: ConversionOutcome): ClassifiedRoute => ({
  method: 'GET', path: '/api/report', params: [], file: 'server.ts', line: 1, snippet: '', bodyHash: 'unchanged', outcome,
});
const guarded = route({ status: 'needsAgent', reason: 'middleware', handlerName, sample });

async function setup(by: ConversionAuthor) {
  const doc = { name: handlerName, route: sample.path, method: sample.method, steps: [] };
  const source = { by, bodyHash: 'unchanged', reason: by === 'agent' ? 'computation' : undefined, docHash: await documentHash(doc) };
  const docs = new Map<string, Record<string, unknown>>([
    [handlerName, { ...doc, source }],
    ['srv-edited', { ...doc, name: 'srv-edited', source }],
    ['srv-personal', { name: 'srv-personal' }],
  ]);
  return {
    readServerHandlers: async () => docs,
    save: vi.fn(),
    remove: vi.fn(async (name: string) => { docs.delete(name); }),
  } satisfies ConversionHandlerStore;
}

async function checkRemoval(by: ConversionAuthor, routes: ClassifiedRoute[]) {
  const store = await setup(by);
  expect(await takeUnsafeHandlersOffline(store, async () => routes)).toEqual([handlerName]);
  expect(store.save).not.toHaveBeenCalled();
  expect([...(await store.readServerHandlers()).keys()]).toEqual(['srv-edited', 'srv-personal']);
  expect((await applyPlan({ routes }, await setup(by))).removed).toEqual([handlerName]);
}

it('regression: publish rechecks a rule-only project and removes a public handler when middleware appears', async () => {
  await checkRemoval('rule', [guarded]);
});

it('regression: an agent handler goes offline for a new reason even when the body hash stayed the same', async () => {
  await checkRemoval('agent', [guarded]);
  await checkRemoval('agent', [route({ status: 'needsAgent', reason: 'outbound-fetch', handlerName, sample })]);
});

it('regression: both kinds of owned handler go offline for unsupported or missing routes', async () => {
  for (const by of ['agent', 'rule'] as const) {
    await checkRemoval(by, [route({ status: 'unsupported', reason: 'opaque-entry' })]);
    await checkRemoval(by, []);
  }
});

it('regression: publish never applies a pending rule replacement', async () => {
  const store = await setup('rule');
  const pending = route({ status: 'rule', handlerName, sample, document: { changed: true } });
  expect(await takeUnsafeHandlersOffline(store, async () => [pending])).toEqual([]);
  expect(store.save).not.toHaveBeenCalled();
  expect(store.remove).not.toHaveBeenCalled();
});
