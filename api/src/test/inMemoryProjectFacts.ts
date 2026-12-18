/**
 * An in-memory `project_facts` for acceptance tests of a learning projection: the writer's
 * row per (tenant, project, key) — an upsert, as the real writer's is — and the REAL governed
 * recall (`memoryService.recall`) read over those rows through the recall eval's arm source
 * (`inMemoryArmSource`, which restates the production arm SQL over an array: tenant, project,
 * expiry and the lexical match all apply).
 */
import type { RecallBenchmarkFixture } from '@seanhogg/builderforce-memory/eval';
import type { Env } from '../env';
import type { ProjectFactWrite } from '../application/knowledge/writeProjectFact';
import type { KnowledgeWriteResult } from '../application/knowledge/writeKnowledge';
import { recall } from '../application/memory/memoryService';
import { FIXTURE_EPOCH_MS, inMemoryArmSource } from '../application/memory/recallEval/inMemoryArmSource';
import { capturingDb } from './capturedWhere';

export interface StoredFact extends ProjectFactWrite {
  tenantId: number;
  projectId: number;
  writes: number;
}

/** No embedding key (no query vector) and every cost lever off (the cut is a plain top-n). */
const RECALL_ENV = { COST_LEVERS_ALL: 'off' } as unknown as Env;

export function inMemoryProjectFacts() {
  const rows = new Map<string, StoredFact>();
  const id = (tenantId: number, projectId: number, key: string) => `${tenantId}:${projectId}:${key}`;
  return {
    rows,
    /** Every stored fact, in write order. */
    all: (): StoredFact[] => [...rows.values()],
    has: (tenantId: number, projectId: number, key: string): boolean => rows.has(id(tenantId, projectId, key)),
    /** The ONE writer's upsert, bound to one tenant's project. */
    write(tenantId: number, projectId: number, fact: ProjectFactWrite): KnowledgeWriteResult {
      const prior = rows.get(id(tenantId, projectId, fact.key));
      rows.set(id(tenantId, projectId, fact.key), { ...fact, tenantId, projectId, writes: (prior?.writes ?? 0) + 1 });
      return { factsWritten: 1, relationsWritten: 0, staleMarked: 0 };
    },
    /**
     * The governed recall, as a caller in `ctx` runs it at `at`, over these rows. A fact whose
     * `expiresAt` is at or before `at` has lapsed and is not recalled (the arm SQL's expiry rule).
     */
    async recall(ctx: { tenantId: number; projectId: number }, query: string, limit = 5, at: Date = new Date()) {
      const corpus = [...rows.values()].map((row, i) => ({
        id: `doc-${i}`,
        text: row.content,
        scope: { kind: 'project', id: String(row.projectId) },
        metadata: {
          tenantId: row.tenantId, key: row.key, importance: row.importance ?? 0.5, ageDays: 0, origin: 'agent',
          expired: row.expiresAt != null && row.expiresAt.getTime() <= at.getTime(),
        },
      }));
      const armSource = inMemoryArmSource({ corpus } as unknown as RecallBenchmarkFixture, { vector: false });
      return recall(RECALL_ENV, capturingDb([]).db, ctx, query, limit, { armSource, now: () => FIXTURE_EPOCH_MS });
    },
  };
}
