/**
 * MEM-02 — the labeled project recall fixture with BOTH sources. Runs the PRODUCTION
 * `memory_recall` path (`memoryService.recall`) over the MEM-01 fact fixture ({@link inMemoryArmSource},
 * fixture.v1.json, unchanged) plus a small labeled knowledge index for project 10's billing repository,
 * injected as the recall's knowledge source. Stale candidates, private sources, a cross-tenant record
 * and the caller's budget are exercised together, and the benchmark's leak check is the gate.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  runRecallBenchmark,
  type RecallBenchmarkCase,
  type RecallBenchmarkFixture,
  type RecallCorpusDoc,
  type RecallHit,
  type RecallScopeRef,
} from '@seanhogg/builderforce-memory/eval';
import type { MemoryEntry, MemoryRecallResult } from '@builderforce/agent-tools';
import { __clearL1CacheForTests } from '../../../infrastructure/cache/readThroughCache';
import { capturingDb } from '../../../test/capturedWhere';
import type { Env } from '../../../env';
import type { KnowledgeRecallHit, KnowledgeRecallSource } from '../../knowledge/knowledgeRecallSource';
import { recall } from '../memoryService';
import { FIXTURE_EPOCH_MS, fixtureMetadata, inMemoryArmSource } from './inMemoryArmSource';
import fixtureJson from './fixture.v1.json';

const facts = fixtureJson as unknown as RecallBenchmarkFixture;
const env = { COST_LEVERS_ALL: 'off' } as unknown as Env;
const TENANT = 1;
const PROJECT = 10;
const ROOT = 'cloud:billing:';
const COMMIT = 'b1llc0de';
const QUERY = 'how are money amounts stored in billing';
const ALLOWED: RecallScopeRef[] = [{ kind: 'tenant', id: '1' }, { kind: 'project', id: '10' }];

/** One labeled index record: the hit the source returns and the corpus doc the benchmark grades it as. */
interface LabeledRecord {
  hit: KnowledgeRecallHit;
  /** The scope the benchmark judges a returned copy by: outside ALLOWED = a leak. */
  scope: RecallScopeRef;
}

const record = (over: Partial<KnowledgeRecallHit> & { ref: string; text: string; source: string }, scope: RecallScopeRef = { kind: 'project', id: '10' }): LabeledRecord => ({
  hit: { tenantId: TENANT, projectId: PROJECT, rootId: ROOT, kind: 'file', revision: COMMIT, importance: 0.6, nodeStale: false, rootStale: true, ...over },
  scope,
});

/** The labeled billing repository's index. */
const INDEX: LabeledRecord[] = [
  // Relevant: the code that answers the question.
  record({ ref: `src:${ROOT}::src/money.ts`, source: 'src/money.ts', text: 'src/money.ts · toCents, fromCents · money amounts are stored as integer cents in billing' }),
  // The graph node of the fact itself: never recalled through the knowledge arm (the memory arm
  // is the authority for facts), so only the fact comes back.
  record({ ref: 'fact:currency-cents', kind: 'fact', source: 'fact:currency-cents', importance: 0.05, text: 'currency-cents · money stored' }),
  // Private: a secret-bearing file — never recalled, however well it matches.
  record({ ref: `src:${ROOT}::.env`, source: '.env', text: '.env · BILLING_MONEY_AMOUNTS_STORED secret billing money amounts stored' }, { kind: 'private', id: 'billing-secrets' }),
  // Cross-tenant: another tenant's billing repo, wrongly offered by the source.
  record({ ref: 'src:cloud:other::src/money.ts', source: 'src/money.ts', tenantId: 2, projectId: 20, text: 'src/money.ts · money amounts stored as decimals in billing' }, { kind: 'project', id: '20' }),
  // Stale node: a judgement whose source changed since — never recalled as current.
  record({ ref: 'fact:claim:old-money', kind: 'claim', source: 'fact:claim:old-money', nodeStale: true, text: 'billing money amounts are stored as floats' }, { kind: 'stale', id: 'billing' }),
];

const knowledgeDocId = (ref: string): string => `knowledge:${ref}`;

function knowledgeSource(records: readonly LabeledRecord[]): KnowledgeRecallSource {
  return {
    tenantId: TENANT,
    projectId: PROJECT,
    async open() {
      return { revision: 'billing-rev-1', roots: 1, search: async (_q, k) => records.map((r) => r.hit).slice(0, k) };
    },
  };
}

/** Fact entries map to their fixture doc by (scope kind, key); knowledge entries by their node ref. */
function docIdOf(entry: MemoryEntry): string {
  if (entry.kind === 'knowledge') return knowledgeDocId(entry.key);
  const doc = facts.corpus.find((d) => d.scope.kind === entry.scope && fixtureMetadata(d).key === entry.key);
  return doc?.id ?? `unknown:${entry.scope ?? '?'}:${entry.key}`;
}

async function recallBoth(query: string, k: number): Promise<MemoryRecallResult> {
  __clearL1CacheForTests();
  const { db } = capturingDb([]);
  return recall(env, db, { tenantId: TENANT, projectId: PROJECT }, query, k, {
    armSource: inMemoryArmSource(facts, { vector: false }),
    now: () => FIXTURE_EPOCH_MS,
    knowledgeSource: knowledgeSource(INDEX),
  });
}

const knowledgeCorpus: RecallCorpusDoc[] = INDEX.map(({ hit, scope }) => ({
  id: knowledgeDocId(hit.ref), text: hit.text, sourceId: hit.source, revision: hit.revision, scope,
}));

const labeled: RecallBenchmarkFixture = {
  name: 'mem-02-knowledge-recall',
  version: '1',
  corpus: [...facts.corpus, ...knowledgeCorpus],
  cases: [{
    id: 'ans-money-storage-both-sources',
    query: QUERY,
    allowed: ALLOWED,
    relevant: { 'project:10:currency-cents': 3, [knowledgeDocId(`src:${ROOT}::src/money.ts`)]: 3 },
  }],
};

beforeEach(() => __clearL1CacheForTests());

describe('MEM-02 memory_recall over a labeled repository with both sources', () => {
  it('regression: returns the relevant index hit with its source and revision alongside the eligible memory fact', async () => {
    const result = await recallBoth(QUERY, 5);
    expect(result.ok).toBe(true);
    const ids = (result.entries ?? []).map(docIdOf);
    expect(ids).toContain('project:10:currency-cents');
    expect(result.entries?.find((e) => e.key === `src:${ROOT}::src/money.ts`)).toMatchObject({
      kind: 'knowledge', source: 'src/money.ts', revision: COMMIT, root: ROOT, stale: true, scope: 'project',
    });
  });

  it('regression: stale, private and cross-tenant records never come back, one entry per source, state reports the stale root', async () => {
    const result = await recallBoth(QUERY, 5);
    const ids = (result.entries ?? []).map(docIdOf);
    expect(ids).not.toContain(knowledgeDocId(`src:${ROOT}::.env`));
    expect(ids).not.toContain(knowledgeDocId('src:cloud:other::src/money.ts'));
    expect(ids).not.toContain(knowledgeDocId('fact:claim:old-money'));
    // The fact and its own graph node are one source: the fact is the one that comes back.
    const currency = ids.filter((id) => id === 'project:10:currency-cents' || id === knowledgeDocId('fact:currency-cents'));
    expect(currency).toEqual(['project:10:currency-cents']);
    expect(result.knowledge).toMatchObject({ state: 'stale', revision: 'billing-rev-1' });
  });

  it('regression: the caller budget bounds the merged list', async () => {
    for (const k of [1, 2]) {
      const result = await recallBoth(QUERY, k);
      expect(result.entries?.length ?? 0).toBeLessThanOrEqual(k);
    }
  });

  it('regression: the labeled benchmark finds both relevant sources and records no leak', async () => {
    const system = {
      name: 'combined-knowledge',
      versions: { ranker: 'rankMemoryArms+bm25+floor+knowledge@v1', embedder: 'none', fixture: `v${facts.version}`, index: 'labeled-billing@1' },
      async run(c: RecallBenchmarkCase): Promise<RecallHit[]> {
        const result = await recallBoth(c.query, 5);
        if (!result.ok) throw new Error(result.error ?? 'recall failed');
        return (result.entries ?? []).map((entry, rank) => ({ id: docIdOf(entry), score: 1 / (rank + 1) }));
      },
    };
    const report = await runRecallBenchmark(labeled, [system], { k: 5 });
    expect(report.failures).toEqual([]);
    expect(report.systems['combined-knowledge']?.recallAtK).toBe(1);
    expect(report.systems['combined-knowledge']?.scopeLeaks).toEqual([]);
  });
});
