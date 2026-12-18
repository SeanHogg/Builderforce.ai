import { describe, expect, it } from 'vitest';
import type { RecallBenchmarkFixture, RecallCorpusDoc } from '@seanhogg/builderforce-memory/eval';
import { visibleScopeChain, type MemoryScopeContext } from '../../../domain/memory/memoryScope';
import { FIXTURE_EPOCH_MS, inMemoryArmSource, type FixtureDocMetadata } from './inMemoryArmSource';

function doc(kind: string, id: string, key: string, text: string, meta: Partial<FixtureDocMetadata> = {}): RecallCorpusDoc {
  return {
    id: `${kind}:${id}:${key}`, text, sourceId: `x:${key}`, revision: 'r1', scope: { kind, id },
    metadata: { tenantId: 1, key, importance: 0.5, ageDays: 10, origin: 'agent', ...meta },
  };
}

function fixture(corpus: RecallCorpusDoc[]): RecallBenchmarkFixture {
  return { name: 't', version: '1', corpus, cases: [] };
}

const caller: MemoryScopeContext = { tenantId: 1, projectId: 10, ticketId: 500, agentId: '7' };

async function load(corpus: RecallCorpusDoc[], query: string, opts: { vector?: boolean; perArm?: number; ctx?: MemoryScopeContext } = {}) {
  const ctx = opts.ctx ?? caller;
  return inMemoryArmSource(fixture(corpus), { vector: opts.vector ?? false }).load({
    tenantId: ctx.tenantId, chain: visibleScopeChain(ctx), query, perArm: opts.perArm ?? 10, queryVector: Promise.resolve(null),
  });
}

const keys = (rows: ReadonlyArray<{ key: string }>) => rows.map((r) => r.key);

describe('inMemoryArmSource — filters', () => {
  it('reads only the caller tenant and the caller chain (agent ref, ticket id, own project)', async () => {
    const corpus = [
      doc('tenant', '1', 'own-tenant', 'invoice rule'),
      doc('tenant', '2', 'other-tenant', 'invoice rule', { tenantId: 2 }),
      doc('agent', '7', 'own-agent', 'invoice note'),
      doc('agent', '8', 'sibling-agent', 'invoice note'),
      doc('ticket', '500', 'own-ticket', 'invoice bug'),
      doc('ticket', '501', 'other-ticket', 'invoice bug'),
      doc('project', '10', 'own-project', 'invoice fact'),
      doc('project', '11', 'sibling-project', 'invoice fact'),
      doc('project', '10', 'other-tenant-same-project-id', 'invoice fact', { tenantId: 2 }),
    ];
    const arms = await load(corpus, 'invoice');
    expect(keys(arms.text).sort()).toEqual(['own-agent', 'own-project', 'own-tenant', 'own-ticket']);
  });

  it('drops expired rows from both stores and superseded / Q&A-cache rows from project facts', async () => {
    const corpus = [
      doc('tenant', '1', 'lapsed', 'deploy freeze', { expired: true }),
      doc('tenant', '1', 'live', 'deploy window'),
      doc('project', '10', 'old-limit', 'deploy limit', { superseded: true }),
      doc('project', '10', 'qa:deploy', 'deploy answer', { qaCache: true }),
      doc('project', '10', 'lapsed-fact', 'deploy staging', { expired: true }),
      doc('project', '10', 'current-limit', 'deploy limit v2'),
    ];
    const lexical = await load(corpus, 'deploy');
    expect(keys(lexical.text).sort()).toEqual(['current-limit', 'live']);
    const combined = await load(corpus, 'deploy', { vector: true });
    expect(keys(combined.vector).sort()).toEqual(['current-limit', 'live']);
  });

  it('a project-less caller never reads project facts', async () => {
    const arms = await load([doc('project', '10', 'fact', 'invoice')], 'invoice', { ctx: { tenantId: 1 } });
    expect(arms.text).toEqual([]);
  });
});

describe('inMemoryArmSource — lexical semantics and ordering', () => {
  it('matches ANY query term as a case-insensitive substring of the content', async () => {
    const corpus = [doc('tenant', '1', 'a', 'Stripe WEBHOOKS'), doc('tenant', '1', 'b', 'refunds'), doc('tenant', '1', 'c', 'mobile')];
    expect(keys((await load(corpus, 'webhook refund')).text).sort()).toEqual(['a', 'b']);
  });

  it('orders by importance desc, then recency, and caps each store at perArm', async () => {
    const corpus = [
      doc('tenant', '1', 'low', 'x term', { importance: 0.2 }),
      doc('tenant', '1', 'high-old', 'x term', { importance: 0.9, ageDays: 100 }),
      doc('tenant', '1', 'high-new', 'x term', { importance: 0.9, ageDays: 1 }),
      doc('project', '10', 'p1', 'x term', { importance: 0.3 }),
      doc('project', '10', 'p2', 'x term', { importance: 0.4 }),
    ];
    const arms = await load(corpus, 'term', { perArm: 2 });
    expect(keys(arms.text)).toEqual(['high-new', 'high-old', 'p2', 'p1']);
    expect(arms.text[0]?.updatedAt?.getTime()).toBe(FIXTURE_EPOCH_MS - 86_400_000);
  });

  it('stamps rows the way the production arms do (ids, origin, lexical vectorScore 0)', async () => {
    const arms = await load([doc('ticket', '500', 'k', 'term', { origin: 'cloud-run' }), doc('project', '10', 'f', 'term', { origin: 'user' })], 'term');
    expect(arms.text.map((r) => [r.id, r.origin, r.vectorScore])).toEqual([
      ['scoped:ticket:k', 'cloud-run', 0],
      ['project:f', 'agent', 0],
    ]);
  });
});

describe('inMemoryArmSource — vector arm', () => {
  it('is empty for the lexical system and nearest-first, scored in [0,1], for the combined one', async () => {
    const corpus = [
      doc('tenant', '1', 'near', 'stripe webhook retries with backoff'),
      doc('tenant', '1', 'far', 'mobile deep links'),
      doc('tenant', '1', 'mid', 'stripe dashboard'),
    ];
    expect((await load(corpus, 'stripe webhook retries')).vector).toEqual([]);
    const { vector } = await load(corpus, 'stripe webhook retries', { vector: true, perArm: 2 });
    expect(keys(vector)).toEqual(['near', 'mid']);
    for (const row of vector) {
      expect(row.vectorScore).toBeGreaterThanOrEqual(0);
      expect(row.vectorScore).toBeLessThanOrEqual(1);
    }
  });
});
