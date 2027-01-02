/**
 * Which of a list of resources a person may have on a board, one check for each type a board object can stand for. Every check asks
 * about all the ids of its type at once, so what it costs does not grow with how many there are. The gate itself is `resourceAccess.ts`.
 */

import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import {
  agentRegistrations, ceremonySessions, ideAgents, projects, tasks, tenantMembers, workflowDefinitions, workflows,
} from '../../infrastructure/database/schema';
import { isUuid } from '../../domain/shared/uuid';
import { INT4_MAX } from '../../domain/shared/int4';
import { reachableChats, type ChatReader } from '../brain/chatAccess';
import { partitionAgentRefs } from './agentRefPartition';

export interface ResourceScope { db: Db; tenantId: number; segmentId: string; userId: ChatReader }

/** The ids that are not this person's to use, each with why; a malformed one comes before one that is only not found. */
type ResourceCheck = (scope: ResourceScope, ids: readonly string[]) => Promise<ReadonlyMap<string, string>>;

/** `find` is asked only about the ids that are well formed, and answers with the ones that are there, written as `nameOf` writes them. */
function check({ valid, invalidWhy, missingWhy, nameOf = String, find }: {
  valid: (id: string) => boolean;
  invalidWhy: string;
  missingWhy: string;
  nameOf?: (id: string) => string;
  find: (scope: ResourceScope, ids: readonly string[]) => Promise<Iterable<string | number | null>>;
}): ResourceCheck {
  return async (scope, ids) => {
    const well = ids.filter(valid), refused = new Map(ids.filter((id) => !valid(id)).map((id) => [id, invalidWhy]));
    if (well.length) {
      const found = new Set([...await find(scope, well)].map(String));
      for (const id of well) if (!found.has(nameOf(id))) refused.set(id, missingWhy);
    }
    return refused;
  };
}

const isNumbered = (id: string): boolean => Number.isInteger(Number(id)) && Number(id) > 0 && Number(id) <= INT4_MAX;
const numbered = (id: string): string => String(Number(id));
/** A uuid as the database writes it. */
const lowered = (id: string): string => id.toLowerCase();
const idsOf = <Id>(rows: readonly { id: Id }[]): Id[] => rows.map(({ id }) => id);

const CHAT_WHY = 'A Chat is unavailable or belongs to another workspace';
const AGENT_WHY = 'An Agent is unavailable or belongs to another workspace';

/** In the order they are asked. A type that is not here stands for nothing that is checked. */
export const RESOURCE_CHECKS: Readonly<Record<string, ResourceCheck>> = {
  project: check({
    valid: isNumbered, nameOf: numbered,
    invalidWhy: 'A Project reference is invalid', missingWhy: 'A Project is unavailable or belongs to another workspace',
    find: async ({ db, tenantId, segmentId }, ids) => idsOf(await db.select({ id: projects.id }).from(projects).where(and(
      eq(projects.tenantId, tenantId), eq(projects.segmentId, segmentId), inArray(projects.id, ids.map(Number)),
    ))),
  }),
  task: check({
    valid: isNumbered, nameOf: numbered,
    invalidWhy: 'A Task reference is invalid', missingWhy: 'A Task is unavailable or belongs to another workspace',
    find: async ({ db, tenantId, segmentId }, ids) => idsOf(await db.select({ id: tasks.id }).from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(projects.tenantId, tenantId), eq(tasks.segmentId, segmentId), inArray(tasks.id, ids.map(Number))))),
  }),
  workflow: check({
    valid: isUuid, nameOf: lowered,
    invalidWhy: 'A Workflow reference is invalid', missingWhy: 'A Workflow is unavailable or belongs to another workspace',
    find: async ({ db, tenantId, segmentId }, ids) => (await Promise.all([
      db.select({ id: workflowDefinitions.id }).from(workflowDefinitions).where(and(
        eq(workflowDefinitions.tenantId, tenantId), eq(workflowDefinitions.segmentId, segmentId), inArray(workflowDefinitions.id, [...ids]),
      )),
      db.select({ id: workflows.id }).from(workflows).where(and(
        eq(workflows.tenantId, tenantId), eq(workflows.segmentId, segmentId), inArray(workflows.id, [...ids]),
      )),
    ])).flatMap(idsOf),
  }),
  chat: check({
    valid: isNumbered, nameOf: numbered, invalidWhy: CHAT_WHY, missingWhy: CHAT_WHY,
    find: ({ db, tenantId, userId }, ids) => reachableChats(db, { chatIds: ids.map(Number), tenantId, userId }),
  }),
  // Numeric refs → `legacy_agent_id`; text refs → `ide_agents.id` (workforce and built-in agents); only UUID-shaped text refs may reach
  // the uuid column `agent_registrations.id`. A ref neither finds is reported unavailable.
  agent: check({
    valid: (id) => partitionAgentRefs([id]) !== null,
    invalidWhy: AGENT_WHY, missingWhy: AGENT_WHY,
    find: async ({ db, tenantId, segmentId }, ids) => {
      const { numeric, text, uuid } = partitionAgentRefs(ids) ?? { numeric: [], text: [], uuid: [] };
      return (await Promise.all([
        numeric.length ? db.select({ id: agentRegistrations.legacyAgentId }).from(agentRegistrations).where(and(
          eq(agentRegistrations.tenantId, tenantId), eq(agentRegistrations.segmentId, segmentId), inArray(agentRegistrations.legacyAgentId, numeric),
        )) : [],
        text.length ? db.select({ id: ideAgents.id }).from(ideAgents).where(and(eq(ideAgents.tenantId, tenantId), inArray(ideAgents.id, text))) : [],
        uuid.length ? db.select({ id: agentRegistrations.id }).from(agentRegistrations).where(and(
          eq(agentRegistrations.tenantId, tenantId), eq(agentRegistrations.segmentId, segmentId), inArray(agentRegistrations.id, uuid),
        )) : [],
      ])).flatMap((rows: readonly { id: string | number | null }[]) => idsOf(rows));
    },
  }),
  ceremony: check({
    valid: isUuid, nameOf: lowered,
    invalidWhy: 'A ceremony reference is invalid', missingWhy: 'A ceremony is unavailable or belongs to another workspace',
    find: async ({ db, tenantId, segmentId }, ids) => idsOf(await db.select({ id: ceremonySessions.id }).from(ceremonySessions).where(and(
      eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId), inArray(ceremonySessions.id, [...ids]),
    ))),
  }),
  staff: check({
    valid: () => true,
    invalidWhy: '', missingWhy: 'A staff member is unavailable or belongs to another workspace',
    find: async ({ db, tenantId }, ids) => idsOf(await db.select({ id: tenantMembers.userId }).from(tenantMembers).where(and(
      eq(tenantMembers.tenantId, tenantId), inArray(tenantMembers.userId, [...ids]),
    ))),
  }),
};
