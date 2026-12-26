/** What the three table adapters of `knowledgeStore.ts` share: the (tenant, project) predicate and the statement bounds. */
import { eq, type SQL } from 'drizzle-orm';
import type { knowledgeScopes, projectFactRelations, projectFacts } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';

/** Refs bound per `IN (…)` list. */
export const IN_CHUNK = 500;
/** Rows one provenance delete removes per statement. */
export const DELETE_CHUNK = 1_000;

type KnowledgeTable = typeof knowledgeScopes | typeof projectFactRelations | typeof projectFacts;

/** The predicate of one project's rows. `tenant` is passed at every call so each statement names its tenant predicate. */
export type ProjectScoped = (table: KnowledgeTable, tenant: number, ...conds: Array<SQL | undefined>) => SQL;

export const projectScoped = (projectId: number): ProjectScoped => (table, tenant, ...conds) =>
  scopedToTenant(table, tenant, eq(table.projectId, projectId), ...conds);
