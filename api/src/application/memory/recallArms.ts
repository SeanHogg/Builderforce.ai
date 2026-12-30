/**
 * The CANDIDATE ARMS of governed recall — where `memoryService.recall` gets the rows it
 * ranks. A port, so ranking + the cut can be run unchanged over a labeled fixture
 * (`recallEval/`), and one Drizzle adapter that is the production read.
 *
 * Three reads, fanned out — not an N+1: each store answers its whole scope chain in ONE
 * query per arm.
 *   1. scoped LEXICAL — `agent_memory` rows in the chain's non-project scopes whose
 *      content ILIKE-matches any query term, unexpired, most important/recent first.
 *   2. PROJECT — `loadProjectFactRecallArms` (lexical + semantic over `project_facts`).
 *   3. scoped SEMANTIC — `annRecallScoped`, when a query vector exists.
 */

import { queryTerms } from '@builderforce/agent-tools/recall';
import { desc, gt, ilike, isNull, or, type SQL } from 'drizzle-orm';
import type { ResolvedScope } from '../../domain/memory/memoryScope';
import { agentMemory } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import { loadProjectFactRecallArms } from '../llm/projectFactsRecall';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { agentMemoryScopeClause } from './agentMemoryFacts';
import { annRecallScoped, type RecalledRow } from './memorySemanticRecall';

export type { RecalledRow };

/** What one recall asks of the stores. */
export interface RecallArmInput {
  tenantId: number;
  /** The caller's visible scope chain, narrowest first (`visibleScopeChain`). */
  chain: ResolvedScope[];
  query: string;
  /** Candidates per arm per store. */
  perArm: number;
  /** The query's vector literal, or null when there is none (no key / vendor failed). */
  queryVector: Promise<string | null>;
}

/** The two fusion inputs: every semantic candidate and every lexical candidate, over both stores. */
export interface RecallArms {
  vector: RecalledRow[];
  text: RecalledRow[];
}

/** Port: load the candidate arms for one recall. */
export interface RecallArmSource {
  load(input: RecallArmInput): Promise<RecallArms>;
}

type ScopedLexicalRow = {
  key: string;
  content: string;
  scopeKind: string;
  origin: string;
  expiresAt: Date | null;
  importance: number;
  updatedAt: Date | null;
};

/** The production arm source: `agent_memory` + `project_facts` through Drizzle. */
export function dbRecallArmSource(db: Db): RecallArmSource {
  return {
    async load({ tenantId, chain, query, perArm, queryVector }) {
      const projectScope = chain.find((scope) => scope.kind === 'project');
      const scopedKinds = chain.filter((s) => s.kind !== 'project');

      const [scopedLexical, project, scopedVector] = await Promise.all([
        scopedKinds.length === 0
          ? Promise.resolve([] as ScopedLexicalRow[])
          : (() => {
              const words = queryTerms(query);
              const matchers = words.map((w) => ilike(agentMemory.content, `%${w}%`));
              const scopeClause = agentMemoryScopeClause(scopedKinds);
              const unexpiredNow = or(isNull(agentMemory.expiresAt), gt(agentMemory.expiresAt, new Date()));
              const lexical: SQL | undefined = matchers.length > 0 ? or(...matchers) : undefined;
              return db
                .select({
                  key: agentMemory.key,
                  content: agentMemory.content,
                  scopeKind: agentMemory.scopeKind,
                  origin: agentMemory.origin,
                  expiresAt: agentMemory.expiresAt,
                  importance: agentMemory.importance,
                  updatedAt: agentMemory.updatedAt,
                })
                .from(agentMemory)
                .where(scopedToTenant(agentMemory, tenantId, scopeClause, unexpiredNow, lexical))
                .orderBy(desc(agentMemory.importance), desc(agentMemory.updatedAt))
                .limit(perArm);
            })(),
        projectScope
          ? loadProjectFactRecallArms(db, tenantId, projectScope.id, query, perArm, queryVector).catch((error: unknown) => {
              reportCaughtError(error, { source: 'memory-service', operation: 'project-recall', level: 'warning' });
              return { vector: [], text: [] };
            })
          : Promise.resolve({ vector: [], text: [] }),
        scopedKinds.length > 0
          ? queryVector.then((literal) => (literal ? annRecallScoped(db, tenantId, scopedKinds, literal, perArm) : []))
          : Promise.resolve([] as RecalledRow[]),
      ]);

      const scopedText: RecalledRow[] = scopedLexical.map((row) => ({
        ...row,
        id: `scoped:${row.scopeKind}:${row.key}`,
        importance: Number(row.importance ?? 0.5),
        updatedAt: row.updatedAt ? new Date(row.updatedAt) : null,
        vectorScore: 0,
      }));
      return { vector: [...scopedVector, ...project.vector], text: [...scopedText, ...project.text] };
    },
  };
}
