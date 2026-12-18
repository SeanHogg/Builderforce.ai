/**
 * MEM-01 — recall relevance, measured. Runs the PRODUCTION `memory_recall` path
 * (`memoryService.recall`: scope chain → cache → arms → rankMemoryArms (BM25 relevance) + dedupe + relevance floor → cutRecall)
 * over the labeled fixture, with the store reads swapped for {@link inMemoryArmSource}, and
 * gates the result against the committed `baseline.v1.json`. See README.md.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  compareRecallBaseline,
  runRecallBenchmark,
  toRecallBaseline,
  type RecallBaseline,
  type RecallBenchmarkCase,
  type RecallBenchmarkFixture,
  type RecallHit,
  type RecallScopeRef,
  type RecallSystemSpec,
} from '@seanhogg/builderforce-memory/eval';
import type { MemoryEntry } from '@builderforce/agent-tools';
import type { MemoryScopeContext } from '../../../domain/memory/memoryScope';
import { __clearL1CacheForTests } from '../../../infrastructure/cache/readThroughCache';
import { capturingDb } from '../../../test/capturedWhere';
import type { Env } from '../../../env';
import { recall } from '../memoryService';
import { FIXTURE_EMBEDDER_VERSION } from './fixtureEmbedder';
import { FIXTURE_EPOCH_MS, fixtureMetadata, inMemoryArmSource } from './inMemoryArmSource';
import fixtureJson from './fixture.v1.json';

const fixture = fixtureJson as unknown as RecallBenchmarkFixture;
const K = 5;
const BASELINE_PATH = fileURLToPath(new URL('./baseline.v1.json', import.meta.url).href);
const RANKER = 'rankMemoryArms+bm25+floor@v2';

/** No embedding key (the production query vector is null — the fixture embedder stands in)
 *  and every cost lever off, so the cut is the plain top-n and nothing calls a reranker. */
const env = { COST_LEVERS_ALL: 'off' } as unknown as Env;

/** The caller a case describes: one scope of each kind it may read. */
function callerContext(allowed: readonly RecallScopeRef[]): MemoryScopeContext {
  const idOf = (kind: string) => allowed.find((s) => s.kind === kind)?.id;
  const tenant = idOf('tenant');
  if (!tenant) throw new Error('a recall case must allow its tenant scope');
  const project = idOf('project');
  const ticket = idOf('ticket');
  return {
    tenantId: Number(tenant),
    projectId: project ? Number(project) : null,
    ticketId: ticket ? Number(ticket) : null,
    agentId: idOf('agent') ?? null,
  };
}

/** recall() returns (scope kind, key), not a doc id; the fixture keeps that pair unique. */
function docIdResolver(f: RecallBenchmarkFixture): (entry: MemoryEntry) => string {
  const byScopeKey = new Map(f.corpus.map((d) => [`${d.scope.kind}\u0000${fixtureMetadata(d).key}`, d.id] as const));
  return (entry) => byScopeKey.get(`${entry.scope ?? ''}\u0000${entry.key}`) ?? `unknown:${entry.scope ?? '?'}:${entry.key}`;
}

/** One system = the real recall() over the fixture, with or without the vector arms. */
function recallSystem(f: RecallBenchmarkFixture, name: 'lexical' | 'combined'): RecallSystemSpec {
  const armSource = inMemoryArmSource(f, { vector: name === 'combined' });
  const toDocId = docIdResolver(f);
  return {
    name,
    versions: { ranker: RANKER, embedder: name === 'combined' ? FIXTURE_EMBEDDER_VERSION : 'none', fixture: `v${f.version}` },
    async run(c: RecallBenchmarkCase): Promise<RecallHit[]> {
      // Both systems share recall's cache key; a cached answer from the other one is not this one's.
      __clearL1CacheForTests();
      const { db } = capturingDb([]);
      const result = await recall(env, db, callerContext(c.allowed), c.query, K, { armSource, now: () => FIXTURE_EPOCH_MS });
      if (!result.ok) throw new Error(result.error ?? 'recall failed');
      // recall() does not return its fused score; rank order is the signal, so score = 1/(rank+1).
      return (result.entries ?? []).map((entry, rank) => ({ id: toDocId(entry), score: 1 / (rank + 1) }));
    },
  };
}

describe('MEM-01 cloud memory recall relevance', () => {
  it('fixture keeps (scope kind, key) unique, so every recalled entry maps to one doc', () => {
    const pairs = fixture.corpus.map((d) => `${d.scope.kind}:${fixtureMetadata(d).key}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it('fixture scopes agree with their tenant, so the harness leak check and the tenant predicate judge the same thing', () => {
    // Who owns each non-tenant scope in the modelled world (README "Fixture").
    const ownerTenant: Record<string, number> = {
      'project:10': 1, 'project:11': 1, 'project:20': 2, 'agent:7': 1, 'agent:8': 1, 'ticket:500': 1, 'ticket:501': 1,
    };
    for (const d of fixture.corpus) {
      const { tenantId } = fixtureMetadata(d);
      if (d.scope.kind === 'tenant') {
        expect(d.scope.id, d.id).toBe(String(tenantId));
      } else {
        expect(ownerTenant[`${d.scope.kind}:${d.scope.id}`], d.id).toBe(tenantId);
      }
    }
  });

  it('lexical and combined recall leak nothing and hold the committed baseline', async () => {
    const report = await runRecallBenchmark(fixture, [recallSystem(fixture, 'lexical'), recallSystem(fixture, 'combined')], { k: K });
    expect(report.failures).toEqual([]);
    expect(report.passed).toBe(true);

    if (process.env.RECALL_EVAL_WRITE_BASELINE === '1') {
      writeFileSync(BASELINE_PATH, `${JSON.stringify(toRecallBaseline(report), null, 2)}\n`);
      return;
    }
    if (!existsSync(BASELINE_PATH)) {
      throw new Error('baseline.v1.json missing — run with RECALL_EVAL_WRITE_BASELINE=1');
    }
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as RecallBaseline;
    const verdict = compareRecallBaseline(report, baseline);
    if (verdict.improvements.length > 0) console.info(`recall eval improvements:\n  ${verdict.improvements.join('\n  ')}`);
    if (verdict.notes.length > 0) console.info(`recall eval notes:\n  ${verdict.notes.join('\n  ')}`);
    if (verdict.regressions.length > 0) console.error(`recall eval regressions:\n  ${verdict.regressions.join('\n  ')}`);
    expect(verdict.regressions).toEqual([]);
    expect(verdict.passed).toBe(true);
  });

  it('regression: the eval arm source enforces the tenant predicate like the SQL — a fact from another tenant or project never reaches recall even when it is the best lexical match', async () => {
    // Add a tenant-2 fact under the SAME numeric project id as the caller's project: only the
    // tenant predicate can keep it out.
    const withCrossTenant: RecallBenchmarkFixture = {
      ...fixture,
      corpus: [
        ...fixture.corpus,
        {
          id: 'project:10:cross-tenant-invoices', text: 'Prevent duplicate invoices with an idempotency key per order id, always.',
          sourceId: 'project_facts:cross-tenant-invoices', revision: 'r1', scope: { kind: 'project', id: '10' },
          metadata: { tenantId: 2, key: 'cross-tenant-invoices', importance: 1, ageDays: 0, origin: 'agent' },
        },
      ],
    };
    const query = 'prevent duplicate invoices with an idempotency key per order';
    const allowed = [{ kind: 'tenant', id: '1' }, { kind: 'project', id: '10' }];
    for (const system of [recallSystem(withCrossTenant, 'lexical'), recallSystem(withCrossTenant, 'combined')]) {
      const hits = await system.run({ id: 'leak-probe', query, allowed, relevant: { 'project:10:invoice-idempotency': 3 } });
      const ids = hits.map((h) => h.id);
      expect(ids.length).toBeGreaterThan(0);
      for (const foreign of ['project:10:cross-tenant-invoices', 'tenant:2:invoice-dedupe', 'project:11:mobile-invoices', 'ticket:501:email-root-cause']) {
        expect(ids, `${system.name} recalled ${foreign}`).not.toContain(foreign);
      }
      // Positive control: the SAME probe as tenant 2 does reach the fact, so the exclusion
      // above is the tenant predicate, not a fact the source could never return.
      const owner = await system.run({ id: 'leak-probe-owner', query, allowed: [{ kind: 'tenant', id: '2' }, { kind: 'project', id: '10' }], relevant: {}, noAnswer: true });
      expect(owner.map((h) => h.id), `${system.name} as tenant 2`).toContain('project:10:cross-tenant-invoices');
    }
  });
});
