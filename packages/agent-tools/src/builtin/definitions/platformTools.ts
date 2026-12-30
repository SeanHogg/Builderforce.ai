import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const platformTools = named({
  'integrations.create': {
    description: 'Store an integration credential (GitHub/GitLab/Jira/etc).',
    parameters: obj({ provider: { type: 'string', enum: ['github', 'gitlab', 'bitbucket', 'jira', 'confluence', 'freshservice'] }, name: S, baseUrl: S, projectId: N, credentials: obj({}) }, ['provider', 'name', 'credentials']),
    mutates: true,
  },
  'integrations.update': {
    description: 'Update an integration credential.',
    parameters: obj({ id: S, name: S, baseUrl: S, isEnabled: B }, ['id']),
    mutates: true,
  },
  'integrations.remove': {
    description: 'Delete an integration credential.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'board_connections.sync': {
    description: 'Trigger a sync for an external board connection.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'project_files.list': {
    description: 'List files in a project.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'project_files.read': {
    description: 'Read a project file’s content.',
    parameters: obj({ projectId: N, path: S, optional: { ...B, description: 'true when the file may not exist: answers { found, path, content } instead of failing.' } }, ['projectId', 'path']),
    mutates: false,
  },
  'project_files.save': {
    description: 'Create or overwrite a project file.',
    parameters: obj({ projectId: N, path: S, content: { type: 'string', minLength: 0, description: 'The full file text; "" writes an empty file.' } }, ['projectId', 'path', 'content']),
    mutates: true,
  },
  'project_files.delete': {
    description: 'Delete a project file.',
    parameters: obj({ projectId: N, path: S }, ['projectId', 'path']),
    mutates: true,
  },
  'projects.check_key': {
    description: 'Check whether a project key (prefix) is available.',
    parameters: obj({ key: S }, ['key']),
    mutates: false,
  },
  'repo_analysis.start': {
    description: 'Run the Architect: create an architecture-analysis task on a project and start it. The result is written back as a PRD. Requires a repo mapped to the project.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: true,
  },
  'analytics.activity_calendar': {
    description: 'Contributor activity calendar (humans + AI agents).',
    parameters: obj({ from: S, to: S, contributorId: N }),
    mutates: false,
  },
  'analytics.sync_agents': {
    description: 'Refresh AI-agent contributor data.',
    parameters: obj({}),
    mutates: true,
  },
  'tasks.dependencies': {
    description: 'List every precedence edge in a project as { dependencies:[{id,predecessorTaskId,successorTaskId,depType}] }. An edge means predecessor MUST FINISH before successor starts — this is what the planning spine and Gantt draw as sequence. Read it before adding edges so you do not duplicate one.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'tasks.add_dependency': {
    description: 'Record that one ticket must finish before another can start: predecessorTaskId BLOCKS taskId. This is how a plan\'s ORDER becomes data — without an edge, "do B after A" exists only in prose and no surface can show or enforce it. Both tickets must be in the SAME project. Rejected (400) if it would create a cycle, so the graph stays a DAG. depType defaults to finish_to_start; the others mirror standard PM scheduling relations.',
    mutates: true,
  },
  'tasks.remove_dependency': {
    description: 'Remove one precedence edge by its id (from tasks.dependencies). Use when the sequence was wrong or the work was re-planned — never to work around a cycle rejection, which means the intended order is contradictory.',
    parameters: obj({ id: N }, ['id']),
    mutates: true,
  },
  'tasks.assignees': {
    description: 'List the FULL team a task can be assigned to — humans AND cloud agents in ONE roster. Returns { humans:[{ref,name}], agents:[{ref,name,role,builtinKind,status,scope,assignedToProject}] }. An agent "ref" is its ide_agents id: set it as `assignedAgentRef` on tasks.create/tasks.update to hand work to that agent (use a human ref as the task\'s assigneeId for a person). Pass projectId to mark which agents are staffed to that project (assignedToProject=true) and prefer those. NEVER invent an assignee/agent ref — only use refs returned by this tool.',
    parameters: obj({ projectId: N }),
    mutates: false,
  },
  'kanban.signoff': {
    description: 'Record a role SIGN-OFF on a ticket as a reviewer acting AS a role (satisfies a lane\'s role/review requirement so the audit clears and the swimlane can advance). verdict "approved" (default), "changes_requested", "waived", or "delegated" (waive/delegate need a reason). ALWAYS pass `contribution` linking the actual work (executionId, prUrl, diffFiles, prdRevision, toolRunId) — an approval with no linked contribution is itself an audit finding. memberKind defaults to "agent" (you), memberRef to your agent id.',
    parameters: obj({ taskId: N, roleKey: S, laneKey: S, verdict: { type: 'string', enum: ['approved', 'changes_requested', 'waived', 'delegated'] }, summary: S, memberRef: S, waiveReason: S, contribution: { type: 'object' } }, ['taskId', 'roleKey']),
    mutates: true,
  },
  'kanban.audit': {
    description: 'Get a ticket\'s role/diagnostic coverage audit (which required lane checks are satisfied vs missing).',
    parameters: obj({ taskId: N }, ['taskId']),
    mutates: false,
  },
  'kanban.handoff': {
    description: 'Record a handoff between two configured lanes on a ticket. Appends an audit entry only. Does not move the ticket, sign off, or dispatch another agent.',
    parameters: obj({ taskId: N, fromLane: S, toLane: S }, ['taskId', 'fromLane', 'toLane']),
    mutates: true,
  },
  'kanban.participants': {
    description: 'Get a ticket\'s Participation Manifest — every required role, its resolved assignee, and its state (pending/assigned/in_progress/completed/changes_requested/waived/unstaffed). An `unstaffed` row is a RESOURCE GAP (no capable resource available).',
    parameters: obj({ taskId: N }, ['taskId']),
    mutates: false,
  },
  'kanban.accountability': {
    description: 'Get a ticket\'s Accountability Report — per required role: Who signed, When, Verdict, Comments, and the linked Contribution — plus gaps (unstaffed/unsigned roles, sign-offs with no contribution, waivers) and %-complete.',
    parameters: obj({ taskId: N }, ['taskId']),
    mutates: false,
  },
  'kanban.assess_resource': {
    description: 'RESOURCE ASSESSMENT — add a role the ticket needs beyond the template (e.g. designer, security). It becomes a required manifest participant that must execute + sign off; if no capable resource is available it is flagged as a resource gap. responsibility defaults to "owner".',
    parameters: obj({ taskId: N, roleKey: S, responsibility: { type: 'string', enum: ['owner', 'reviewer', 'contributor'] }, stageKey: S, note: S }, ['taskId', 'roleKey']),
    mutates: true,
  },
  'kanban.assign_participant': {
    description: 'Assign or reassign an agent/user to an EXISTING ticket Participation Manifest role. Replaces the current assignee rather than creating a duplicate participant, and resets the role to assigned so the new assignee must provide fresh evidence.',
    parameters: obj({ taskId: N, roleKey: S, assigneeRef: S, assigneeKind: { type: 'string', enum: ['agent', 'user'] } }, ['taskId', 'roleKey', 'assigneeRef', 'assigneeKind']),
    mutates: true,
  },
  'kanban.remove_participant': {
    description: 'Remove one specific Participation Manifest slot by participant id. Required-role safeguards reject removal when it would leave the ticket without its sole required responsibility.',
    parameters: obj({ taskId: N, participantId: S }, ['taskId', 'participantId']),
    mutates: true,
  },
  'kanban.coordinate': {
    description: 'Run the ticket Coordinator now: ensure its template manifest exists and dispatch the next required role-capable participant. The ticket assignee coordinates; producers do the scoped work.',
    parameters: obj({ taskId: N }, ['taskId']),
    mutates: true,
  },
  'kanban.materialize_work_items': {
    description: 'Create one assigned child task per staffed ROLE in the ticket manifest (a role required in several stages still gets ONE child; an existing child is reused, never duplicated). Call after resource assessment so delivery scope rolls up to the parent ticket and every required resource has explicit work. Call it on the parent ticket: on a ticket that is itself a fan-out child it creates nothing and returns { created: 0, skipped: "fanout_child", reason }.',
    parameters: obj({ taskId: N }, ['taskId']),
    mutates: true,
  },
});
