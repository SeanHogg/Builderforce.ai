/**
 * A Postgres (PGlite) holding the tables a world replay reads, and one small project in it. The tables are made from the
 * schema's own columns, without their keys and defaults, so a column the code reads is there under its real name.
 *
 * Workspace 7, project 1, board BOARD. People: `boss` (manager), `ann` (on the project's team and the board), `vic` (a
 * viewer on neither). Workspace 8 has project 2.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../../../infrastructure/database/connection';
import {
  activityEvents, agentHosts, contributors, creationSessionEvents, creationSessionProjectLinks, creationSessions, executions, ideAgents, meetingAttendees,
  meetings, memberships, objects, platformModules, projects, rolePermissionOverrides, securityTicketAccess, tasks, taskStatusTransitions, teamMembers,
  teamProjects, teams, tenantMemberModules, toolAuditDaily, toolAuditEvents, userPermissionOverrides, users,
} from '../../../infrastructure/database/schema';
import type { ReplayViewer } from '../replayModel';

const TABLES: readonly PgTable[] = [
  activityEvents, agentHosts, contributors, creationSessionEvents, creationSessionProjectLinks, creationSessions, executions, ideAgents, meetingAttendees,
  meetings, memberships, objects, platformModules, projects, rolePermissionOverrides, securityTicketAccess, tasks, taskStatusTransitions, teamMembers,
  teamProjects, teams, tenantMemberModules, toolAuditDaily, toolAuditEvents, userPermissionOverrides, users,
];

export const TENANT = 7;
export const OTHER_TENANT = 8;
export const PROJECT = 1;
export const OTHER_PROJECT = 2;
export const SEGMENT = '99999999-9999-4999-8999-999999999999';
export const BOARD = '11111111-1111-4111-8111-111111111111';
export const CARD = '22222222-2222-4222-8222-222222222222';
export const MEETING = '33333333-3333-4333-8333-333333333333';
export const uuidOf = (n: number): string => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;

/** The range every test reads: one hour of a day long settled. */
export const NOW = Date.UTC(2026, 11, 31, 12);
export const FROM = Date.UTC(2026, 11, 30, 9);
export const TO = Date.UTC(2026, 11, 30, 10);
/** `minute` of the range, with a microsecond part so that order below a millisecond counts. */
export const at = (minute: number, micros = 0): string => new Date(FROM + minute * 60_000).toISOString().replace('Z', String(micros).padStart(3, '0'));

export const viewer = (userId: string, role: string, tenantId = TENANT): ReplayViewer => ({ tenantId, segmentId: SEGMENT, userId, role });
export const boss = viewer('boss', 'manager');
export const ann = viewer('ann', 'developer');
export const vic = viewer('vic', 'viewer');

/** A column type without what a bare table does not have (enum types, extensions). */
const bareType = (type: string): string => (/^(?:serial|bigserial|integer|bigint|smallint|boolean|uuid|text|varchar|timestamp|date|jsonb|real|double precision|numeric)\b/.test(type) ? type : 'text');

export interface ReplayDb {
  client: PGlite;
  db: Db;
  insert(table: string, ...rows: Array<Record<string, unknown>>): Promise<void>;
  /** Every table emptied and the small project written again. */
  reset(): Promise<void>;
}

export async function openReplayDb(): Promise<ReplayDb> {
  const client = new PGlite();
  const names = TABLES.map((table) => getTableConfig(table).name);
  for (const table of TABLES) {
    const { name, columns } = getTableConfig(table);
    await client.exec(`CREATE TABLE "${name}" (${columns.map((column) => `"${column.name}" ${bareType(column.getSQLType())}`).join(', ')})`);
    // `serial` is NOT NULL by itself; rows here state their ids.
  }
  const insert: ReplayDb['insert'] = async (table, ...rows) => {
    for (const row of rows) {
      const keys = Object.keys(row);
      await client.query(`INSERT INTO "${table}" (${keys.map((key) => `"${key}"`).join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    }
  };
  const reset = async () => {
    await client.exec(names.map((name) => `DELETE FROM "${name}";`).join('\n'));
    await insert('projects', { id: PROJECT, tenant_id: TENANT, key: 'ONE', name: 'One' }, { id: OTHER_PROJECT, tenant_id: OTHER_TENANT, key: 'TWO', name: 'Two' });
    await insert('users', { id: 'boss', display_name: 'Boss' }, { id: 'ann', display_name: 'Ann' }, { id: 'vic', display_name: 'Vic' });
    await insert('teams', { id: 1, tenant_id: TENANT, name: 'Team' });
    await insert('team_projects', { id: 1, team_id: 1, project_id: PROJECT });
    await insert('team_members', { id: 1, team_id: 1, member_kind: 'human', member_ref: 'ann', member_name: 'Ann' });
    await insert('ide_agents', { id: 'agent-7', tenant_id: TENANT, name: 'Bob' });
    await insert('creation_sessions', { id: BOARD, tenant_id: TENANT, title: 'Board', status: 'active', last_activity_at: at(0) });
    await insert('creation_session_project_links', { session_id: BOARD, project_id: PROJECT, link_kind: 'app' });
    await insert('objects', { id: uuidOf(1), tenant_id: TENANT, kind: 'creation_session', ref_id: BOARD });
    await insert('memberships', { id: 1, tenant_id: TENANT, object_id: uuidOf(1), member_kind: 'user', member_ref: 'ann', role: 'editor', state: 'active' });
    await insert('tasks',
      { id: 10, project_id: PROJECT, title: 'Build it', task_type: 'task' },
      { id: 11, project_id: PROJECT, title: 'Secret hole', task_type: 'security' },
      { id: 20, project_id: OTHER_PROJECT, title: 'Elsewhere', task_type: 'task' });
  };
  return { client, db: drizzle(client) as unknown as Db, insert, reset };
}

/** One run of `agent-7`, minute `from` to `to`. */
export const run = (id: number, task: number, from: number, to: number | null, more: Record<string, unknown> = {}) => ({
  id, task_id: task, tenant_id: TENANT, cloud_agent_ref: 'agent-7', status: to === null ? 'running' : 'completed', mode: 'live',
  started_at: at(from), completed_at: to === null ? null : at(to), created_at: at(from), ...more,
});

/** One tool call of a run. */
export const call = (id: number, execution: number, minute: number, tool: string, more: Record<string, unknown> = {}) => ({
  id, tenant_id: TENANT, execution_id: execution, cloud_agent_ref: 'agent-7', tool_name: tool, category: 'tool', ts: at(minute), created_at: at(minute), ...more,
});
