/**
 * knowledgeStore — the Postgres adapter behind {@link KnowledgeStorePort}: the stored half
 * of the knowledge graph (PRD 38 §4.2) for one (tenant, project), one adapter per table:
 *
 *   facts      `knowledgeFactStore`: `project_facts` rows anchored to the root's sources (every fact
 *              WRITE goes through `upsertProjectFact`, reached from `writeKnowledge`);
 *   relations  `knowledgeRelationStore`: `project_fact_relations`, upserted on (tenant, project, from, to, kind);
 *   scopes     `knowledgeScopeStore`: `knowledge_scopes`, one row per reviewed root.
 *
 * Scope membership is derived, never stored (3NF): a fact belongs to a root when one of its
 * anchors names one of the root's sources; a relation when an end is one of the root's
 * `src:` refs or one of those facts.
 */
import type { Db } from '../../infrastructure/database/connection';
import { knowledgeFactStore } from './knowledgeFactStore';
import type { KnowledgeStorePort } from './knowledgePorts';
import { knowledgeRelationStore } from './knowledgeRelationStore';
import { knowledgeScopeStore } from './knowledgeScopeStore';
import { projectScoped } from './knowledgeStoreScoped';

export { MAX_SCOPE_FACTS, factOriginOf } from './knowledgeFactStore';
export { MAX_SCOPE_RELATIONS } from './knowledgeRelationStore';

export function drizzleKnowledgeStore(db: Db, tenantId: number, projectId: number): KnowledgeStorePort {
  const scoped = projectScoped(projectId);
  const relations = knowledgeRelationStore(db, tenantId, projectId, scoped);
  return {
    ...knowledgeScopeStore(db, tenantId, projectId, scoped),
    ...knowledgeFactStore(db, tenantId, scoped, relations.deleteRelationsOf),
    ...relations,
  };
}
