import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const tasksTools = named({
  'tasks.get': {
    description: 'Get a task by id, including implementer activity and stale-delivery evidence. If the numeric id is missing, a ticket whose title starts with `#<id>:` (or `#<id> `) in this workspace is returned instead.',
    parameters: obj({ id: N }, ['id']),
    mutates: false,
  },
  'tasks.create': {
    description: 'Create an ACCOUNTABLE ticket on a project board. The assignee is the ticket Coordinator/Manager (not necessarily its producer): pass exactly one of assignedUserId, assignedAgentRef, or assignedAgentHostId. If omitted, the project Delivery Manager is assigned, falling back to the requesting human. Creation also derives the board process-template participation manifest. AFTER creation, scope the required workforce with kanban.assess_resource for every role implied by the work, inspect kanban.accountability, and use kanban.materialize_work_items to create one child task per resource. Set taskType="epic" for a planning Epic, "gap" for missing follow-up work, "bug" for a defect report, or parentTaskId to nest under an Epic. An Epic is not an OKR. PLAN IT IN TIME: pass startDate AND dueDate (ISO dates) whenever the work has a known window — a ticket with neither is invisible on the planning spine, the Gantt and the calendar until the AI Manager back-fills one, and sequence between tickets belongs in tasks.add_dependency, not in prose. Idempotent by project + title, and the match is a NEAR-duplicate one: a rephrasing of a ticket already on the board ("Login redirect loop needs fixing" against "Fix login redirect loop") returns THAT ticket with `deduped:true` instead of filing a second one, so do not re-file work you already recorded — read the returned ticket and advance it. Reconciliation also repairs missing coordination/manifest data on the existing ticket. The result carries `autoRun: { dispatched, reason, detail }` when the created ticket landed in a lane that could start work — `dispatched:false` means no agent picked it up, so relay `detail` rather than implying work started.',
    parameters: obj({ projectId: N, title: S, description: S, priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] }, startDate: S, dueDate: S, taskType: { type: 'string', enum: ['task', 'epic', 'gap', 'bug'] }, parentTaskId: N, assignedUserId: S, assignedAgentRef: S, assignedAgentHostId: N }, ['projectId', 'title']),
    mutates: true,
  },
  'tasks.update': {
    description: 'Update a task (title, description, status/lane, priority, startDate, dueDate, archived). Close a ticket by moving it to "done" or "cancelled"; archive it (archived: true) to take it off the board while keeping it recoverable (archived: false restores it) — prefer archiving over tasks.delete.startDate/dueDate are ISO dates that place the ticket on the planning spine, Gantt and calendar; pass null to UN-schedule. Reclassify with taskType, re-parent under an Epic with parentTaskId (null to detach), or (re)assign via exactly one of assignedUserId/assignedAgentRef/assignedAgentHostId (null unassigns). Omitted fields are left untouched. When a lane move or a (re)assignment could start work, the result carries `autoRun: { dispatched, reason, detail, agentRef, runNowCandidate? }` — the autonomy verdict. ALWAYS read it: `dispatched:false` means NO agent started, so report `detail` to the user instead of claiming work has begun.',
    parameters: obj({ id: N, title: S, description: S, status: S, priority: S, startDate: { type: ['string', 'null'] }, dueDate: { type: ['string', 'null'] }, archived: B, taskType: { type: 'string', enum: ['task', 'epic'] }, parentTaskId: { type: ['number', 'null'] }, assignedUserId: { type: ['string', 'null'] }, assignedAgentRef: { type: ['string', 'null'] }, assignedAgentHostId: { type: ['number', 'null'] } }, ['id']),
    mutates: true,
  },
  'tasks.delete': {
    description: 'Permanently delete a task — it cannot be recovered. Only when the user explicitly asked to delete; otherwise archive it with tasks.update { archived: true }.',
    parameters: obj({ id: N }, ['id']),
    mutates: true,
  },
  'tasks.move': {
    description: 'Move a task to another project board (re-keys it).',
    parameters: obj({ id: N, projectId: N }, ['id', 'projectId']),
    mutates: true,
  },
});
