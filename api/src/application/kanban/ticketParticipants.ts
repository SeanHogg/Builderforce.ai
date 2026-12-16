/**
 * Ticket Participation Manifest + Accountability Record
 * (PRD 37 §5.2, §5.9, archived in docs/done/2026-11.md).
 *
 * The manifest is the per-ticket, forward-looking roster: who MUST participate on a
 * ticket (role + responsibility), who has, and with what evidence. It is DERIVED
 * from the ticket's board requirements and kept dynamic — a Resource Assessment step
 * ADDS roles (a designer, a security engineer) the template didn't foresee, and an
 * added role with no capable+available resource surfaces as an audited RESOURCE GAP.
 *
 * Each participant may materialize as a CHILD TASK of the primary ticket, so the
 * parent's real %-complete rolls up from the children (a first-class reporting axis).
 *
 * The Accountability Report is the operator's headline surface: for every required
 * role — Who signed (identity + role), When, Verdict, Comments, and a link to the
 * Contribution that backs it — plus the gaps (unstaffed roles, unsigned roles,
 * sign-offs with no linked contribution, audited waivers). The sign-off ledger is
 * append-only, so this record is immutable history.
 */
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { TaskRepository } from '../../infrastructure/repositories/TaskRepository';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { getOrSetCached, getCacheVersion, bumpCacheVersion } from '../../infrastructure/cache/readThroughCache';
import {
  boards, ideAgents, projects, swimlaneRequirements, swimlanes, tasks, tenantMembers,
  ticketParticipants, ticketRoleSignoffs, users,
} from '../../infrastructure/database/schema';
import { roleDisplayName } from './roleCatalog';
import { resolveRoleCapableAgents } from './roleCapability';
import { projectRoleAssignments } from '../../infrastructure/database/schema';
import { requirementApplies, type RequirementTaskScope, type Responsibility } from './types';
import { hasNonDraftPr, loadTaskPrSignal } from './taskPrSignal';
import { ADVANCEABLE_PARTICIPANT_STATES, blocksCompletion, isParticipantSatisfied } from './participantStates';
import { computeAccountabilityGaps, slotKey, type AccountabilityGapSeverity } from './accountabilityGaps';
import { isAutoAttestedContribution } from './signoffContribution';
import type { SignoffContribution } from '../audit/ticketAuditService';
import { TaskStatus } from '../../domain/shared/types';
import { findCanonicalBoard } from '../swimlane/canonicalBoard';
import { decideParticipantRemoval } from './participantRemovalPolicy';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { excluded } from '../../infrastructure/database/upsert';
import { deferPastResponse } from '../shared/requestScope';
import { reportCaughtError } from '../observability/caughtErrorReporter';

// Role display names come from the ONE resolver in `roleCatalog` (this module used to
// keep its own private copy, and it disagreed with the lane gate's).
const roleName = roleDisplayName;

const versionKey = (taskId: number) => `participants:task:${taskId}`;
const projectVersionKey = (projectId: number) => `participants:project:${projectId}`;

/** Compact per-ticket progress for the board — the %-complete rollup chip. */
export interface ParticipantsSummaryRow {
  taskId: number;
  completed: number;
  required: number;
  percent: number;
  /**
   * Required slots with NO assignee at all.
   *
   * `TicketParticipantsService.resolveAssignee` falls back to the first role-capable
   * agent in the tenant when no `project_role_assignments` pin exists, so a ticket
   * acquires up to ten required reviewers no operator ever staffed — and those slots gate
   * completion and merge. They appeared ONLY on the ticket's Sign-off & Accountability
   * tab: the header and the board card showed nothing, so the ticket read as unassigned
   * while the manager correctly reported ten outstanding sign-offs. Counting them here is
   * what lets both surfaces say so.
   */
  unstaffed: number;
}

export type ParticipantState =
  | 'pending' | 'assigned' | 'in_progress' | 'completed' | 'changes_requested' | 'waived' | 'skipped' | 'unstaffed';

export interface ManifestParticipant {
  id: string;
  stageKey: string | null;
  roleKey: string;
  roleName: string;
  responsibility: Responsibility;
  required: boolean;
  source: string;
  assigneeKind: string | null;
  assigneeRef: string | null;
  assigneeName: string | null;
  state: ParticipantState;
  signoffId: string | null;
  childTaskId: number | null;
  evidence: unknown;
  note: string | null;
}

export interface AccountabilitySignoff {
  laneKey: string | null;
  roleKey: string;
  roleName: string;
  memberKind: string | null;
  memberRef: string | null;
  memberName: string | null;
  verdict: string;
  summary: string | null;
  contribution: SignoffContribution | null;
  /**
   * True when the platform credited this record from a finished run rather than a member
   * recording a verdict (`contribution.autoAttested`). Denormalized onto the wire type so
   * the Sign-off & Accountability tab can badge it without every surface re-inspecting
   * the jsonb bag — the flag was already carried in `contribution` and no surface read it,
   * so an auto-attested credit looked identical to a considered verdict.
   */
  autoAttested: boolean;
  waiveReason: string | null;
  createdAt: string;
}

export type AccountabilityGapKind =
  | 'unsigned' | 'unstaffed' | 'no_contribution' | 'waived' | 'changes_requested'
  /** An approval the PLATFORM credited from a completed run rather than a member
   *  judging the work — see {@link ./signoffContribution.isAutoAttestedContribution}. */
  | 'auto_attested';

/**
 * Severity of a gap — the reason the report can no longer paint every line red.
 *
 * `blocking` is something actually WRONG (nobody can do the role, changes were
 * requested and left unresolved, an approval with no evidence behind it).
 * `advisory` is a slot that simply has not got there yet, or a recorded, reasoned
 * waiver. Rendering the second bucket as an error contradicted the table right
 * below it, which showed those same slots as "Assigned" / "In progress".
 *
 * The classification itself lives in `accountabilityGaps` (pure + unit-tested).
 */
export type { AccountabilityGapSeverity };

export interface AccountabilityGap {
  kind: AccountabilityGapKind;
  severity: AccountabilityGapSeverity;
  roleKey: string;
  roleName: string;
  /**
   * SLOT identity, not just role identity. A ticket routinely carries the same role
   * twice (Architect as owner AND as reviewer), so a gap keyed on `roleKey` alone
   * rendered as two identical lines that matched no particular table row.
   */
  stageKey: string | null;
  responsibility: Responsibility | null;
  /** The slot's participant state, so the gap line can say the same thing its row's State chip does. */
  state: ParticipantState | null;
  /** Free text for gaps that carry one (a waiver's reason). Localized copy is derived from `kind`/`state`. */
  reason: string | null;
  detail: string;
}

export interface AccountabilityReport {
  taskId: number;
  requiredCount: number;
  completedCount: number;
  percentComplete: number;
  participants: ManifestParticipant[];
  signoffs: AccountabilitySignoff[];
  gaps: AccountabilityGap[];
}

/** A concrete participant resolved by the CALLER (kind/ref/name), bypassing role lookup. */
export interface ExplicitAssignee {
  kind: string;
  ref: string;
  name: string;
}

export interface AddParticipantInput {
  roleKey: string;
  responsibility?: Responsibility;
  stageKey?: string | null;
  note?: string | null;
  /**
   * Provenance of the slot. `lane_agent` is a slot materialised from a lane's
   * `swimlane_agent_assignments` staffing on a board that declares no requirements
   * (see `swimlane/laneApprover.ts`) — distinct from `template` so it never suppresses
   * template derivation, and distinct from `assessment`/`manual` so a human's resource
   * assessment is never confused with an inferred staffing slot.
   */
  source?: 'assessment' | 'manual' | 'lane_agent';
  /**
   * Pin the participant to a SPECIFIC resource instead of resolving one by role.
   *
   * Needed because the lane's staffed agent is not necessarily what `resolveAssignee`
   * would pick (that walks project pin → first role-capable agent). A slot whose
   * assignee is some other role-capable agent would send the sign-off request to an
   * agent the operator never staffed on the lane.
   */
  assignee?: ExplicitAssignee | null;
}

export interface AssignParticipantInput {
  roleKey: string;
  assigneeRef: string;
  assigneeKind: 'agent' | 'user';
}

export interface AssignParticipantResult {
  updated: number;
  participants: ManifestParticipant[];
}

/** Port for creating a child work-item task — injected from the route (TaskService). */
export type CreateChildTask = (input: {
  title: string;
  parentTaskId: number;
  assignedAgentRef?: string | null;
  assignedUserId?: string | null;
}) => Promise<{ id: number }>;

/** What one materialize pass did. */
export interface MaterializeWorkItemsResult {
  /** Child tasks newly created (at most one per role). */
  created: number;
  /** Participant rows newly linked to a child (new or reused). */
  linked: number;
  /** Set when nothing was materialized on purpose: the ticket is itself a fan-out child. */
  skipped?: 'fanout_child';
}

/**
 * A refusal from this service, carrying the status it answers with: 400 for a
 * malformed request, 404 for a task / role / assignee that is not there, 409 for
 * a removal the participation policy forbids. Routes read `status` through
 * `statusOf` instead of sniffing the sentence.
 */
export class TicketParticipantError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409) {
    super(message);
    this.name = 'TicketParticipantError';
  }
}

interface SlotSeed {
  stageKey: string | null;
  roleKey: string;
  responsibility: Responsibility;
  required: boolean;
}

export class TicketParticipantsService {
  constructor(private readonly db: Db) {}

  private async bump(env: Env, taskId: number): Promise<void> {
    await bumpCacheVersion(env, versionKey(taskId));
    const ctx = await this.taskContext(taskId);
    if (ctx) await bumpCacheVersion(env, projectVersionKey(ctx.projectId));
  }

  /** Invalidate a ticket's cached manifest/accountability + its project summary. */
  async invalidate(env: Env, taskId: number): Promise<void> {
    await this.bump(env, taskId);
  }

  /** Assign or reassign every manifest slot for one role. The role must already
   * exist: resource assessment owns slot creation, while this operation only
   * staffs an existing contract. Reassignment resets the slot to `assigned` so
   * evidence produced by the previous assignee cannot silently credit the new one. */
  async assignParticipant(
    env: Env,
    tenantId: number,
    taskId: number,
    input: AssignParticipantInput,
  ): Promise<AssignParticipantResult> {
    const roleKey = input.roleKey.trim();
    const assigneeRef = input.assigneeRef.trim();
    if (!Number.isInteger(taskId) || taskId <= 0) throw new TicketParticipantError('taskId must be a positive integer', 400);
    if (!roleKey) throw new TicketParticipantError('roleKey is required', 400);
    if (!assigneeRef) throw new TicketParticipantError('assigneeRef is required', 400);
    if (input.assigneeKind !== 'agent' && input.assigneeKind !== 'user') {
      throw new TicketParticipantError('assigneeKind must be "agent" or "user"', 400);
    }

    const [task] = await this.db
      .select({ id: tasks.id })
      .from(tasks)
      .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.tenantId, tenantId)))
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (!task) throw new TicketParticipantError('task not found', 404);

    const slots = await this.db
      .select({ id: ticketParticipants.id })
      .from(ticketParticipants)
      .where(and(
        eq(ticketParticipants.tenantId, tenantId),
        eq(ticketParticipants.taskId, taskId),
        eq(ticketParticipants.roleKey, roleKey),
      ));
    if (!slots.length) throw new TicketParticipantError(`participant role "${roleKey}" not found on task`, 404);

    let assigneeName: string;
    let storedKind: 'agent' | 'human';
    if (input.assigneeKind === 'agent') {
      const [agent] = await this.db
        .select({ name: ideAgents.name })
        .from(ideAgents)
        .where(and(eq(ideAgents.tenantId, tenantId), eq(ideAgents.id, assigneeRef), eq(ideAgents.status, 'active')))
        .limit(1);
      if (!agent) throw new TicketParticipantError('active agent assignee not found in tenant', 404);
      assigneeName = agent.name;
      storedKind = 'agent';
    } else {
      const [member] = await this.db
        .select({ name: users.displayName, email: users.email })
        .from(tenantMembers)
        .innerJoin(users, eq(users.id, tenantMembers.userId))
        .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.userId, assigneeRef)))
        .limit(1);
      if (!member) throw new TicketParticipantError('user assignee is not a tenant member', 404);
      assigneeName = member.name ?? member.email;
      storedKind = 'human';
    }

    const updated = await this.db
      .update(ticketParticipants)
      .set({
        assigneeKind: storedKind,
        assigneeRef,
        assigneeName,
        state: 'assigned',
        signoffId: null,
        evidence: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(ticketParticipants.tenantId, tenantId),
        eq(ticketParticipants.taskId, taskId),
        eq(ticketParticipants.roleKey, roleKey),
      ))
      .returning();
    await this.bump(env, taskId);
    return { updated: updated.length, participants: updated.map((row) => this.mapRow(row)) };
  }

  /**
   * Done gate (PRD §5.5 / AC-2): on a LIFECYCLE-MANAGED board, a ticket cannot reach a
   * terminal (Done) lane while any required participant is not completed-with-evidence.
   * Returns the outstanding role names so the caller can show why. No-op (never blocks)
   * on un-managed boards, so legacy behaviour is unchanged.
   */
  async doneGate(env: Env, tenantId: number, taskId: number, targetStatus: string): Promise<{ blocked: boolean; outstanding: string[] }> {
    const ctx = await this.taskContext(taskId);
    if (!ctx) return { blocked: false, outstanding: [] };
    const board = await findCanonicalBoard(this.db, ctx.projectId);
    if (!board || !board.lifecycleManaged) return { blocked: false, outstanding: [] };
    const [lane] = await this.db.select({ isTerminal: swimlanes.isTerminal }).from(swimlanes).where(scopedToTenant(swimlanes, tenantId, eq(swimlanes.boardId, board.id), eq(swimlanes.key, targetStatus))).limit(1);
    const terminal = lane?.isTerminal ?? targetStatus === TaskStatus.DONE;
    if (!terminal) return { blocked: false, outstanding: [] };
    const report = await this.getAccountability(env, tenantId, taskId);
    const outstanding = report.participants.filter(blocksCompletion).map((p) => p.roleName);
    return { blocked: outstanding.length > 0, outstanding };
  }

  /**
   * Attribution (§5.6): record that a role's manifest participant ran on the ticket,
   * linked to the execution it ran AS. Best-effort and non-destructive — only advances a
   * not-yet-terminal slot (pending/assigned/unstaffed/in_progress) and never downgrades a
   * completed/changes_requested/waived state. No-op until the manifest is derived.
   *
   * IT MARKS `in_progress` AND NOTHING ELSE, DELIBERATELY. This used to complete a
   * PRODUCER slot outright when the ticket had a pull request — a write that DID NOT
   * SURVIVE. `syncStates` recomputes every slot from the sign-off ledger and preserves
   * only `in_progress`, so a `completed` with no ledger row behind it was reverted to
   * `assigned` by the next recompute; and `coordinateCompletedStage` calls `syncStates`
   * as its FIRST act, immediately before reading the manifest to decide whether to
   * advance. The credit was therefore erased microseconds before the only check that
   * cared could read it — which is why 110 completed runs in a day advanced zero lanes.
   *
   * Completion is now recorded where it lasts: `attestCompletedRoleRun` writes a real
   * ledger entry, and `syncStates` derives `completed` from that. This method's job is
   * only to record that a run touched the slot.
   */
  async recordRunAttribution(env: Env, tenantId: number, taskId: number, opts: { roleKey: string; stageKey?: string | null; executionId?: number; prUrl?: string }): Promise<void> {
    const all = await this.db
      .select({ id: ticketParticipants.id, stageKey: ticketParticipants.stageKey, state: ticketParticipants.state, responsibility: ticketParticipants.responsibility, evidence: ticketParticipants.evidence })
      .from(ticketParticipants)
      .where(and(eq(ticketParticipants.tenantId, tenantId), eq(ticketParticipants.taskId, taskId), eq(ticketParticipants.roleKey, opts.roleKey)));
    if (!all.length) return;
    // Prefer the slot for the exact stage the run served; else any advanceable slot.
    const exact = opts.stageKey != null ? all.filter((r) => r.stageKey === opts.stageKey && ADVANCEABLE_PARTICIPANT_STATES.has(r.state as ParticipantState)) : [];
    const targets = exact.length ? exact : all.filter((r) => ADVANCEABLE_PARTICIPANT_STATES.has(r.state as ParticipantState));
    if (!targets.length) return;
    // Each slot keeps its own evidence, so the updates differ per row: one batch
    // (a single round trip) instead of one UPDATE per slot.
    const state: ParticipantState = 'in_progress';
    const updates = targets.map((r) => {
      const evidence = {
        ...(r.evidence && typeof r.evidence === 'object' ? r.evidence : {}),
        ...(opts.executionId != null ? { executionId: opts.executionId } : {}),
        ...(opts.prUrl ? { prUrl: opts.prUrl } : {}),
      };
      return this.db.update(ticketParticipants).set({ state, evidence, updatedAt: new Date() }).where(scopedToTenant(ticketParticipants, tenantId, eq(ticketParticipants.id, r.id)));
    });
    await this.db.batch(updates as unknown as Parameters<typeof this.db.batch>[0]);
    await this.bump(env, taskId);
  }

  /** Thin wrapper: mark a dispatched role `in_progress` with its execution (no evidence). */
  async markRoleInProgress(env: Env, tenantId: number, taskId: number, roleKey: string, stageKey: string | null, executionId: number): Promise<void> {
    await this.recordRunAttribution(env, tenantId, taskId, { roleKey, stageKey, executionId });
  }

  /**
   * Per-ticket participation progress for a whole project's board — the %-complete
   * chip. Cached on the project version token (bumped on any participant write).
   * Only tickets with a materialized manifest appear.
   */
  async projectSummary(env: Env, tenantId: number, projectId: number): Promise<ParticipantsSummaryRow[]> {
    const version = await getCacheVersion(env, projectVersionKey(projectId));
    return getOrSetCached(env, `participants:summary:project:${projectId}:v:${version}`, async () => {
      const rows = await this.db
        .select({
          taskId: ticketParticipants.taskId, required: ticketParticipants.required,
          state: ticketParticipants.state, assigneeRef: ticketParticipants.assigneeRef,
        })
        .from(ticketParticipants)
        .innerJoin(tasks, eq(tasks.id, ticketParticipants.taskId))
        .where(and(eq(ticketParticipants.tenantId, tenantId), eq(tasks.projectId, projectId)));
      const byTask = new Map<number, { completed: number; required: number; unstaffed: number }>();
      for (const r of rows) {
        if (!r.required) continue;
        const agg = byTask.get(r.taskId) ?? { completed: 0, required: 0, unstaffed: 0 };
        agg.required += 1;
        if (isParticipantSatisfied(r.state)) agg.completed += 1;
        // UNSTAFFED is classified by `assigneeRef`, not by the state column — the same
        // rule `classifySignoffOwnership` uses. A slot can sit in `in_progress` with a
        // null assignee (the run that put it there is long gone), and reading the state
        // would report that slot as worked-on by nobody.
        else if (!r.assigneeRef) agg.unstaffed += 1;
        byTask.set(r.taskId, agg);
      }
      return [...byTask.entries()].map(([taskId, a]) => ({
        taskId, completed: a.completed, required: a.required, unstaffed: a.unstaffed,
        percent: a.required === 0 ? 100 : Math.round((a.completed / a.required) * 100),
      }));
    });
  }

  private async taskContext(taskId: number): Promise<{ projectId: number; taskType: string | null; actionType: string | null } | null> {
    const [row] = await this.db.select({ projectId: tasks.projectId, taskType: tasks.taskType, actionType: tasks.actionType }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
    return row ? { projectId: row.projectId, taskType: row.taskType, actionType: row.actionType } : null;
  }

  /** The required role/review slots across the ticket's whole board lifecycle, scoped
   *  to the ticket's type/condition (a Security ticket includes the security role; a
   *  docs ticket excludes QA). */
  private async templateSlots(projectId: number, task: RequirementTaskScope): Promise<SlotSeed[]> {
    const board = await findCanonicalBoard(this.db, projectId);
    if (!board) return [];
    const laneRows = await this.db
      .select({ id: swimlanes.id, key: swimlanes.key, position: swimlanes.position })
      .from(swimlanes)
      .where(eq(swimlanes.boardId, board.id))
      .orderBy(asc(swimlanes.position));
    if (!laneRows.length) return [];
    const laneById = new Map(laneRows.map((l) => [l.id, l]));
    const reqRows = await this.db
      .select()
      .from(swimlaneRequirements)
      .where(inArray(swimlaneRequirements.swimlaneId, laneRows.map((l) => l.id)));
    const slots: SlotSeed[] = [];
    for (const r of reqRows) {
      if (r.kind !== 'role' && r.kind !== 'review') continue;
      if (!requirementApplies({ ticketType: r.ticketType, condition: r.condition }, task)) continue;
      const lane = laneById.get(r.swimlaneId);
      const responsibility: Responsibility = (r.responsibility as Responsibility) ?? (r.kind === 'review' ? 'reviewer' : 'owner');
      slots.push({ stageKey: lane?.key ?? null, roleKey: r.ref, responsibility, required: r.isRequired });
    }
    return slots;
  }

  /** Resolve the best concrete assignee for a role (explicit pin → capable agent). */
  private async resolveAssignee(env: Env, tenantId: number, projectId: number, roleKey: string): Promise<{ kind: string; ref: string; name: string } | null> {
    const pins = await this.db
      .select({ projectId: projectRoleAssignments.projectId, kind: projectRoleAssignments.assigneeKind, ref: projectRoleAssignments.assigneeRef, name: projectRoleAssignments.assigneeName })
      .from(projectRoleAssignments)
      .where(and(
        eq(projectRoleAssignments.tenantId, tenantId),
        eq(projectRoleAssignments.roleKey, roleKey),
        or(eq(projectRoleAssignments.projectId, projectId), isNull(projectRoleAssignments.projectId)),
      ));
    pins.sort((a, b) => Number(b.projectId === projectId) - Number(a.projectId === projectId));
    const pin = pins[0];
    if (pin) return { kind: pin.kind, ref: pin.ref, name: pin.name ?? pin.ref };
    const [agent] = await resolveRoleCapableAgents(env, this.db, tenantId, projectId, roleKey);
    return agent ? { kind: 'agent', ref: agent.ref, name: agent.name } : null;
  }

  /**
   * Derive (idempotently) the template-sourced manifest for a ticket and resolve each
   * slot's assignee. Safe to call repeatedly — the unique slot index upserts. Does NOT
   * remove assessment-added rows. Returns the number of template slots present.
   */
  async deriveManifest(env: Env, tenantId: number, taskId: number): Promise<number> {
    const ctx = await this.taskContext(taskId);
    if (!ctx) return 0;
    const projectId = ctx.projectId;
    // `has_pr`-conditioned requirements need the ticket's PR signal at derivation time.
    // One indexed read on a path that already fans out per slot — see
    // {@link ./types.RequirementTaskScope} for why an unresolved signal fails closed.
    const hasPr = hasNonDraftPr(await loadTaskPrSignal(this.db, tenantId, taskId));
    const slots = await this.templateSlots(projectId, { taskType: ctx.taskType, actionType: ctx.actionType, hasPr });
    const now = new Date();
    // Resolve each ROLE once, not once per slot: a template with the same role on
    // three stages was three identical roster reads.
    const byRole = new Map<string, Awaited<ReturnType<typeof this.resolveAssignee>>>();
    for (const roleKey of new Set(slots.map((s) => s.roleKey))) {
      byRole.set(roleKey, await this.resolveAssignee(env, tenantId, projectId, roleKey));
    }
    const rows = slots.map((s) => {
      const assignee = byRole.get(s.roleKey) ?? null;
      return {
        tenantId,
        taskId,
        stageKey: s.stageKey,
        roleKey: s.roleKey,
        responsibility: s.responsibility,
        required: s.required,
        source: 'template',
        assigneeKind: assignee?.kind ?? null,
        assigneeRef: assignee?.ref ?? null,
        assigneeName: assignee?.name ?? null,
        state: assignee ? 'assigned' : (s.required ? 'unstaffed' : 'pending'),
        quorumGroup: `${s.stageKey ?? ''}:${s.roleKey}:${s.responsibility}`,
        createdAt: now,
        updatedAt: now,
      };
    });
    if (rows.length) {
      // ONE multi-row upsert for the manifest.
      await this.db
        .insert(ticketParticipants)
        .values(rows)
        .onConflictDoUpdate({
          target: [ticketParticipants.taskId, ticketParticipants.stageKey, ticketParticipants.roleKey, ticketParticipants.responsibility, ticketParticipants.source],
          // Re-resolve assignee (roster may have changed) but never clobber a live state.
          set: {
            assigneeKind: excluded(ticketParticipants.assigneeKind),
            assigneeRef: excluded(ticketParticipants.assigneeRef),
            assigneeName: excluded(ticketParticipants.assigneeName),
            required: excluded(ticketParticipants.required),
            updatedAt: now,
          },
        });
    }
    await this.syncStates(env, tenantId, taskId);
    await this.bump(env, taskId);
    return slots.length;
  }

  /**
   * Resource Assessment — add a role the ticket needs beyond the template (designer,
   * security engineer, …). Resolves a capable resource; when none is available the
   * row lands `unstaffed` — a first-class, audited RESOURCE GAP that blocks Done.
   *
   * Idempotent on the slot's unique index (taskId, stageKey, roleKey, responsibility,
   * source), so a caller on a per-lane-entry hot path may call it every hop.
   */
  async addParticipant(env: Env, tenantId: number, taskId: number, input: AddParticipantInput): Promise<ManifestParticipant | null> {
    const ctx = await this.taskContext(taskId);
    if (!ctx) return null;
    const projectId = ctx.projectId;
    const responsibility = input.responsibility ?? 'owner';
    const source = input.source ?? 'assessment';
    // An explicitly-named resource wins over role-based resolution (see ExplicitAssignee).
    const assignee = input.assignee ?? await this.resolveAssignee(env, tenantId, projectId, input.roleKey);
    const now = new Date();
    const [row] = await this.db
      .insert(ticketParticipants)
      .values({
        tenantId,
        taskId,
        stageKey: input.stageKey ?? null,
        roleKey: input.roleKey,
        responsibility,
        required: true,
        source,
        assigneeKind: assignee?.kind ?? null,
        assigneeRef: assignee?.ref ?? null,
        assigneeName: assignee?.name ?? null,
        state: assignee ? 'assigned' : 'unstaffed',
        note: input.note ?? null,
        quorumGroup: `${input.stageKey ?? ''}:${input.roleKey}:${responsibility}`,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [ticketParticipants.taskId, ticketParticipants.stageKey, ticketParticipants.roleKey, ticketParticipants.responsibility, ticketParticipants.source],
        set: { assigneeKind: assignee?.kind ?? null, assigneeRef: assignee?.ref ?? null, assigneeName: assignee?.name ?? null, note: input.note ?? null, updatedAt: now },
      })
      .returning();
    await this.bump(env, taskId);
    return row ? this.mapRow(row) : null;
  }

  /** Waive/remove an assessment-added participant (audited elsewhere via sign-off). */
  async removeParticipant(env: Env, tenantId: number, taskId: number, participantId: string): Promise<void> {
    const rows = await this.db
      .select({
        id: ticketParticipants.id,
        roleKey: ticketParticipants.roleKey,
        responsibility: ticketParticipants.responsibility,
        required: ticketParticipants.required,
        source: ticketParticipants.source,
      })
      .from(ticketParticipants)
      .where(scopedToTenant(ticketParticipants, tenantId, eq(ticketParticipants.taskId, taskId)));
    const target = rows.find((row) => row.id === participantId);
    if (!target) throw new TicketParticipantError('participant not found on task', 404);
    const decision = decideParticipantRemoval(target, rows);
    if (!decision.allowed) throw new TicketParticipantError(decision.message, 409);
    await this.db
      .delete(ticketParticipants)
      .where(and(eq(ticketParticipants.tenantId, tenantId), eq(ticketParticipants.taskId, taskId), eq(ticketParticipants.id, participantId)));
    await this.bump(env, taskId);
  }

  /**
   * Materialize child work-item tasks for the not-yet-materialized participants that
   * have a resolved assignee, linked back via childTaskId, so the parent ticket's
   * %-complete rolls up from real board tasks.
   *
   * AT MOST ONE CHILD PER ROLE. A manifest slot is (stage, role, responsibility, source),
   * so one role required in three stages is three rows — and used to be three
   * `[Role] <title>` copies of the same work (~700 of 984 archived tickets in one tenant
   * were these copies). Rows are grouped by role. A role's child is, in order:
   *   1. the child some row of the role already links to — if that child is still LIVE
   *      (a non-archived child of this ticket); an archived or moved link does not count;
   *   2. a live child of this ticket titled exactly `[Role] <title>`;
   *   3. a new child.
   * Every pending row of the role (unlinked, or linked to a dead child) links to it.
   *
   * WHO COORDINATES A ROLE'S CHILD. When one role is staffed by different people across
   * stages, the role still gets ONE child, assigned to the FIRST-STAFFED participant:
   * pending rows ordered by their stage's lane position on the canonical board (the
   * ticket-wide stage first, unknown stages last), then by participant id. Deterministic,
   * so a replay never flips the owner.
   *
   * RACE-SAFE LINKS. Each link is a compare-and-set (`… WHERE child_task_id IS NOT
   * DISTINCT FROM <what we read>`). If a concurrent materialize linked every row first,
   * the child created here is surplus: it is archived and the conflict REPORTED.
   *
   * A ticket that is ITSELF a fan-out child materializes nothing (`skipped:
   * 'fanout_child'`) — otherwise a replay fans children out into grandchildren.
   */
  async materializeWorkItems(env: Env, tenantId: number, taskId: number, createChild: CreateChildTask): Promise<MaterializeWorkItemsResult> {
    // ONE read per table: the ticket + its live children, and the ticket's manifest
    // + any row that names the ticket as somebody's fan-out child.
    const [taskRows, participantRows] = await Promise.all([
      this.db
        .select({ id: tasks.id, projectId: tasks.projectId, title: tasks.title, parentTaskId: tasks.parentTaskId, archived: tasks.archived })
        .from(tasks)
        .where(scopedToTenant(tasks, tenantId, or(eq(tasks.id, taskId), and(eq(tasks.parentTaskId, taskId), eq(tasks.archived, false))))),
      this.db
        .select()
        .from(ticketParticipants)
        .where(and(
          eq(ticketParticipants.tenantId, tenantId),
          or(eq(ticketParticipants.taskId, taskId), eq(ticketParticipants.childTaskId, taskId)),
        )),
    ]);
    if (participantRows.some((r) => r.childTaskId === taskId)) return { created: 0, linked: 0, skipped: 'fanout_child' };

    const parent = taskRows.find((r) => r.id === taskId);
    const parentTitle = parent?.title ?? `Ticket #${taskId}`;
    const liveChildIds = new Set<number>();
    const liveChildByTitle = new Map<string, number>();
    for (const r of taskRows) {
      if (r.id === taskId || r.parentTaskId !== taskId || r.archived === true) continue;
      liveChildIds.add(r.id);
      if (!liveChildByTitle.has(r.title)) liveChildByTitle.set(r.title, r.id);
    }
    const isLive = (childTaskId: number | null): childTaskId is number => childTaskId != null && liveChildIds.has(childTaskId);

    const byRole = new Map<string, typeof participantRows>();
    for (const r of participantRows) {
      if (r.taskId !== taskId) continue;
      const group = byRole.get(r.roleKey) ?? [];
      group.push(r);
      byRole.set(r.roleKey, group);
    }
    const pendingByRole = new Map([...byRole].map(([roleKey, group]) => [roleKey, group.filter((r) => !isLive(r.childTaskId) && r.assigneeRef)]));
    // Lane order is only needed to pick a coordinator among DIFFERENT assignees.
    const mixed = [...pendingByRole.values()].some((p) => new Set(p.map((r) => `${r.assigneeKind}:${r.assigneeRef}`)).size > 1);
    const stageRank = mixed && parent ? await this.stageRanks(parent.projectId, tenantId) : new Map<string, number>();
    const rankOf = (stageKey: string | null): number => (stageKey == null ? -1 : stageRank.get(stageKey) ?? Number.MAX_SAFE_INTEGER);

    // Children are still created one at a time (task creation allocates per-board
    // state); the participant links they produce are written in ONE batch after.
    const links: Array<{ participantId: string; childTaskId: number; previous: number | null; createdHere: boolean }> = [];
    for (const [roleKey, group] of byRole) {
      const pending = (pendingByRole.get(roleKey) ?? [])
        .sort((x, y) => rankOf(x.stageKey) - rankOf(y.stageKey) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
      const first = pending[0];
      if (!first) continue;
      const title = `[${roleName(roleKey)}] ${parentTitle}`;
      let childId: number | null = group.map((r) => r.childTaskId).find(isLive) ?? liveChildByTitle.get(title) ?? null;
      let createdHere = false;
      if (childId == null) {
        const child = await createChild({
          title,
          parentTaskId: taskId,
          assignedAgentRef: first.assigneeKind === 'agent' ? first.assigneeRef : null,
          assignedUserId: first.assigneeKind === 'human' ? first.assigneeRef : null,
        }).catch((error) => {
          reportCaughtError(error, { source: 'application/kanban/ticketParticipants.ts', operation: 'materializeWorkItems createChild' });
          return null;
        });
        if (!child) continue;
        childId = child.id;
        createdHere = true;
      }
      for (const r of pending) links.push({ participantId: r.id, childTaskId: childId, previous: r.childTaskId, createdHere });
    }

    let linked = 0;
    const linkedChildren = new Set<number>();
    if (links.length) {
      // Compare-and-set: link only a row still holding what we read.
      const results = await this.db.batch(links.map((l) => this.db.update(ticketParticipants)
        .set({ childTaskId: l.childTaskId, updatedAt: new Date() })
        .where(scopedToTenant(
          ticketParticipants, tenantId, eq(ticketParticipants.id, l.participantId),
          l.previous == null ? isNull(ticketParticipants.childTaskId) : eq(ticketParticipants.childTaskId, l.previous),
        ))
        .returning({ id: ticketParticipants.id })) as unknown as Parameters<typeof this.db.batch>[0]) as unknown as unknown[];
      links.forEach((l, i) => {
        const rows = results[i];
        if (Array.isArray(rows) && rows.length > 0) {
          linked += 1;
          linkedChildren.add(l.childTaskId);
        }
      });
    }
    // A child created here that no row ended up pointing at lost a race with a concurrent
    // materialize: archive it (the repository write behind TaskService.archiveMany — this
    // service holds a Db, not a TaskService) and report the conflict.
    const createdIds = [...new Set(links.filter((l) => l.createdHere).map((l) => l.childTaskId))];
    const surplus = createdIds.filter((id) => !linkedChildren.has(id));
    if (surplus.length) {
      reportCaughtError(new Error(`materialize race: ${surplus.length} surplus child task(s) archived`), {
        source: 'application/kanban/ticketParticipants.ts', operation: 'materializeWorkItems link conflict',
        context: { taskId, tenantId, surplus },
      });
      await new TaskRepository(this.db).setArchived(tenantId, surplus, true);
    }
    const created = createdIds.length - surplus.length;
    // The child ROWS and the count are the contract and stay inline above.
    //
    // The cache `bump` is INLINE, right after the child rows: the materialize route
    // returns `{ created }` and the client immediately re-reads the ticket, its
    // children and the project board. A bump deferred past the response let that
    // re-read hit the pre-materialize cache — new children invisible until the TTL.
    //
    // Only `syncStates` is deferred: it is a pure, idempotent re-derivation of the
    // participant states (manifest + append-only sign-off ledger), multi-hop with no
    // bound, and it does not change `created`. When it lands it bumps AGAIN, so the
    // re-derived states are not hidden behind the cache the first bump refreshed.
    // Where there is no invocation to attach to (a unit test, a non-Worker caller)
    // it is awaited inline, so those callers behave exactly as before.
    if (linked) {
      await this.bump(env, taskId);
      await this.rollupPastResponse(env, tenantId, taskId);
    }
    return { created, linked };
  }

  /** Lane position of each stage key on the project's canonical board (the stage order). */
  private async stageRanks(projectId: number, tenantId: number): Promise<Map<string, number>> {
    const board = await findCanonicalBoard(this.db, projectId, tenantId);
    if (!board) return new Map();
    const lanes = await this.db
      .select({ key: swimlanes.key, position: swimlanes.position })
      .from(swimlanes)
      .where(eq(swimlanes.boardId, board.id))
      .orderBy(asc(swimlanes.position));
    return new Map(lanes.map((l, i) => [l.key, Number.isFinite(Number(l.position)) ? Number(l.position) : i]));
  }

  /**
   * The deferred half of {@link materializeWorkItems}' bookkeeping: recompute participant
   * states, then invalidate the ticket and project caches a second time (the first bump
   * already ran inline). Runs after the response when the invocation has a `waitUntil`;
   * awaited inline when it does not.
   *
   * The deferred promise must never become an unhandled rejection — after the response
   * there is no caller left, and an unhandled rejection kills the Worker isolate. A
   * failure is reported through the caught-error sink instead, exactly as a deferred
   * on-assign assessment is.
   */
  private async rollupPastResponse(env: Env, tenantId: number, taskId: number): Promise<void> {
    const rollup = (async () => {
      await this.syncStates(env, tenantId, taskId);
      await this.bump(env, taskId);
    })();
    if (deferPastResponse(rollup)) {
      // Swallowed deliberately: this runs after the response, so rethrowing would be
      // an unhandled rejection with no caller left to catch it. Reported instead.
      rollup.catch((error: unknown) => {
        reportCaughtError(error, {
          source: 'application/kanban/ticketParticipants.ts',
          operation: 'materializeChildTasks rollup (deferred)',
          context: { taskId, tenantId },
        });
      });
      return;
    }
    await rollup;
  }

  /**
   * Recompute each participant's state from the append-only sign-off ledger, its child
   * task's status, and evidence. Persists changed rows. Called on write events (sign-off,
   * add, materialize) — reads stay cached.
   */
  async syncStates(env: Env, tenantId: number, taskId: number): Promise<void> {
    // The participants and the sign-off ledger are independent reads — one wave.
    const [rows, signoffs] = await Promise.all([
      this.db.select().from(ticketParticipants).where(and(eq(ticketParticipants.tenantId, tenantId), eq(ticketParticipants.taskId, taskId))),
      // Latest sign-off per role (append-only ledger — last verdict wins).
      this.db
        .select({ id: ticketRoleSignoffs.id, laneKey: ticketRoleSignoffs.laneKey, roleKey: ticketRoleSignoffs.roleKey, verdict: ticketRoleSignoffs.verdict, createdAt: ticketRoleSignoffs.createdAt })
        .from(ticketRoleSignoffs)
        .where(scopedToTenant(ticketRoleSignoffs, tenantId, eq(ticketRoleSignoffs.taskId, taskId)))
        .orderBy(asc(ticketRoleSignoffs.createdAt)),
    ]);
    if (!rows.length) return;

    const latestBySlot = new Map<string, { id: string; verdict: string }>();
    // A verdict recorded WITHOUT a laneKey, indexed by role alone. `laneKey` is optional
    // on the sign-off route and the MCP tool, so an agent that omits it produced a ledger
    // row keyed `:role` that matched NO lane-scoped slot — the verdict was recorded and
    // then ignored by every gate reading the manifest. An unscoped sign-off is best read
    // as "this role approved the ticket", so it is applied to that role's slots as a
    // FALLBACK only; an exact lane match always wins.
    const latestByRole = new Map<string, { id: string; verdict: string }>();
    for (const s of signoffs) {
      latestBySlot.set(slotKey(s.laneKey, s.roleKey), { id: s.id, verdict: s.verdict });
      if (s.laneKey == null) latestByRole.set(s.roleKey, { id: s.id, verdict: s.verdict });
    }

    // Child task statuses for rollup.
    const childIds = rows.map((r) => r.childTaskId).filter((n): n is number => n != null);
    const childStatus = new Map<number, string>();
    if (childIds.length) {
      const kids = await this.db.select({ id: tasks.id, status: tasks.status }).from(tasks).where(scopedToTenant(tasks, tenantId, inArray(tasks.id, childIds)));
      for (const k of kids) childStatus.set(k.id, k.status);
    }

    // Changed rows are collected and persisted in ONE batch, not one UPDATE each.
    const changed: Array<{ id: string; state: ParticipantState; signoffId: string | null }> = [];
    for (const r of rows) {
      const so = latestBySlot.get(slotKey(r.stageKey, r.roleKey)) ?? latestByRole.get(r.roleKey);
      // PRESERVE `in_progress`. It is written by run ATTRIBUTION
      // (`recordRunAttribution`, i.e. "a run for this role/stage finalized"), which is
      // evidence this function cannot re-derive from the ledger or the child task — so
      // recomputing the baseline as `assigned` silently ERASED the record that a run had
      // already served the slot. It erased it constantly, too: `listParticipants`
      // re-derives whenever the ticket has no `template`-sourced row (which is every
      // ticket on a board with no `swimlane_requirements`), and `deriveManifest` ends by
      // calling this method. Any consumer keyed on `in_progress` — the producer
      // re-dispatch guard here, and the lane-agent approval rule in
      // `swimlane/laneApprover.ts` — therefore saw the slot bounce back to `assigned` and
      // either re-dispatched work already in flight or never asked for the sign-off at
      // all. A sign-off / child-task status / delegation below still overrides it.
      //
      // …BUT ONLY WHILE SOMEBODY OWNS IT. `in_progress` was preserved unconditionally,
      // including for a slot whose `assigneeRef` had since become null (the agent was
      // unhired, the pin was cleared, the role was re-resolved). Such a slot was neither
      // DISPATCHABLE (nothing to dispatch) nor reported as `unstaffed` by its state
      // column — it read as work in flight that nobody was doing, forever.
      // `classifySignoffOwnership` classifies by `assigneeRef` rather than by state, so
      // no gate is wrong today, but every consumer still keyed on the state column sees
      // the lie. Dropping to `unstaffed` here makes the two agree.
      //
      // THE RUN EVIDENCE IS NOT LOST: it lives in `evidence` (`executionId`, `prUrl`,
      // `unattestedRuns`), which this function never touches. Only the claim that
      // somebody is currently working it goes away — which is the claim that was false.
      const ownerlessInProgress = r.state === 'in_progress' && !r.assigneeRef;
      let state: ParticipantState = r.state === 'in_progress' && !ownerlessInProgress
        ? 'in_progress'
        : (r.assigneeRef ? 'assigned' : (r.required ? 'unstaffed' : 'pending'));
      let signoffId: string | null = r.signoffId;
      if (r.childTaskId != null) {
        const st = childStatus.get(r.childTaskId);
        if (st === TaskStatus.DONE) state = 'completed';
        else if (st && st !== TaskStatus.BACKLOG && st !== TaskStatus.TODO) state = 'in_progress';
      }
      if (so) {
        signoffId = so.id;
        if (so.verdict === 'approved' || so.verdict === 'waived') state = so.verdict === 'waived' ? 'waived' : 'completed';
        else if (so.verdict === 'changes_requested') state = 'changes_requested';
        else if (so.verdict === 'delegated') state = 'assigned';
      }
      if (state !== r.state || signoffId !== r.signoffId) changed.push({ id: r.id, state, signoffId });
    }
    if (changed.length) {
      await this.db.batch(changed.map((c) => this.db.update(ticketParticipants)
        .set({ state: c.state, signoffId: c.signoffId, updatedAt: new Date() })
        .where(scopedToTenant(ticketParticipants, tenantId, eq(ticketParticipants.id, c.id)))) as unknown as Parameters<typeof this.db.batch>[0]);
    }
  }

  private mapRow(r: typeof ticketParticipants.$inferSelect): ManifestParticipant {
    return {
      id: r.id,
      stageKey: r.stageKey,
      roleKey: r.roleKey,
      roleName: roleName(r.roleKey),
      responsibility: r.responsibility as Responsibility,
      required: r.required,
      source: r.source,
      assigneeKind: r.assigneeKind,
      assigneeRef: r.assigneeRef,
      assigneeName: r.assigneeName,
      state: r.state as ParticipantState,
      signoffId: r.signoffId,
      childTaskId: r.childTaskId,
      evidence: r.evidence,
      note: r.note,
    };
  }

  /** Keep the explicit assessment `owner` slot synchronized with the task's actual
   * coordinator. The task assignment is authoritative; changing it invalidates any
   * evidence recorded for the previous owner. Invalid/missing assignees remain an
   * explicit `unstaffed` resource gap rather than resolving to a random role pin. */
  private async syncOwnerAssignee(env: Env, tenantId: number, taskId: number): Promise<void> {
    const [task] = await this.db
      .select({
        assignedUserId: tasks.assignedUserId,
        assignedAgentRef: tasks.assignedAgentRef,
      })
      .from(tasks)
      .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.tenantId, tenantId)))
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (!task) return;

    let assignee: { kind: 'human' | 'agent'; ref: string; name: string } | null = null;
    if (task.assignedUserId) {
      const [member] = await this.db
        .select({ name: users.displayName, email: users.email })
        .from(tenantMembers)
        .innerJoin(users, eq(users.id, tenantMembers.userId))
        .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.userId, task.assignedUserId)))
        .limit(1);
      if (member) assignee = { kind: 'human', ref: task.assignedUserId, name: member.name ?? member.email };
    } else if (task.assignedAgentRef) {
      const [agent] = await this.db
        .select({ name: ideAgents.name })
        .from(ideAgents)
        .where(and(eq(ideAgents.tenantId, tenantId), eq(ideAgents.id, task.assignedAgentRef), eq(ideAgents.status, 'active')))
        .limit(1);
      if (agent) assignee = { kind: 'agent', ref: task.assignedAgentRef, name: agent.name };
    }

    const owners = await this.db
      .select({
        id: ticketParticipants.id,
        assigneeKind: ticketParticipants.assigneeKind,
        assigneeRef: ticketParticipants.assigneeRef,
        assigneeName: ticketParticipants.assigneeName,
      })
      .from(ticketParticipants)
      .where(scopedToTenant(ticketParticipants, tenantId, and(
        eq(ticketParticipants.taskId, taskId),
        eq(ticketParticipants.roleKey, 'owner'),
        eq(ticketParticipants.responsibility, 'owner'),
      )));
    const stale = owners.filter((owner) => owner.assigneeKind !== assignee?.kind
      || owner.assigneeRef !== assignee?.ref
      || owner.assigneeName !== assignee?.name);
    if (!stale.length) return;
    // Every stale owner slot takes the SAME assignee: one update, not one per slot.
    await this.db.update(ticketParticipants).set({
      assigneeKind: assignee?.kind ?? null,
      assigneeRef: assignee?.ref ?? null,
      assigneeName: assignee?.name ?? null,
      state: assignee ? 'assigned' : 'unstaffed',
      signoffId: null,
      evidence: null,
      updatedAt: new Date(),
    }).where(scopedToTenant(ticketParticipants, tenantId, inArray(ticketParticipants.id, stale.map((owner) => owner.id))));
    await this.bump(env, taskId);
  }

  /** Cached manifest read; derives on first access when empty. */
  async listParticipants(env: Env, tenantId: number, taskId: number): Promise<ManifestParticipant[]> {
    // Assessment/manual rows do not prove the board-template manifest was derived.
    // A coordinator may assess resources before a template is applied; previously
    // that single row permanently suppressed all BA→Architect→Developer→QA slots.
    const [templateRow] = await this.db.select({ id: ticketParticipants.id }).from(ticketParticipants)
      .where(and(eq(ticketParticipants.tenantId, tenantId), eq(ticketParticipants.taskId, taskId), eq(ticketParticipants.source, 'template')))
      .limit(1);
    if (!templateRow) {
      await this.deriveManifest(env, tenantId, taskId);
    }
    await this.syncOwnerAssignee(env, tenantId, taskId);
    const version = await getCacheVersion(env, versionKey(taskId));
    return getOrSetCached(env, `participants:list:${taskId}:v:${version}`, async () => {
      const rows = await this.db
        .select()
        .from(ticketParticipants)
        .where(and(eq(ticketParticipants.tenantId, tenantId), eq(ticketParticipants.taskId, taskId)))
        .orderBy(asc(ticketParticipants.createdAt));
      return rows.map((r) => this.mapRow(r));
    });
  }

  /**
   * The Accountability Report — the "open a ticket and see the standard was met"
   * surface. Cached on the per-task version token (bumped on any sign-off / manifest
   * write). Assembles participants + the append-only sign-off history + the gaps.
   */
  async getAccountability(env: Env, tenantId: number, taskId: number): Promise<AccountabilityReport> {
    const participants = await this.listParticipants(env, tenantId, taskId);
    const version = await getCacheVersion(env, versionKey(taskId));
    // `s2` = report SHAPE version. Gaps gained `severity`/slot identity, and a cached
    // pre-`severity` payload would be read as "nothing blocking" by the UI's filter —
    // so the key changes with the shape rather than relying on entries expiring.
    return getOrSetCached(env, `participants:accountability:s2:${taskId}:v:${version}`, async () => {
      const soRows = await this.db
        .select()
        .from(ticketRoleSignoffs)
        .where(scopedToTenant(ticketRoleSignoffs, tenantId, eq(ticketRoleSignoffs.taskId, taskId)))
        .orderBy(asc(ticketRoleSignoffs.createdAt));
      const signoffs: AccountabilitySignoff[] = soRows.map((s) => ({
        laneKey: s.laneKey,
        roleKey: s.roleKey,
        roleName: roleName(s.roleKey),
        memberKind: s.memberKind,
        memberRef: s.memberRef,
        memberName: s.memberName,
        verdict: s.verdict,
        summary: s.summary,
        contribution: (s.contribution as SignoffContribution | null) ?? null,
        autoAttested: isAutoAttestedContribution(s.contribution as Record<string, unknown> | null),
        waiveReason: s.waiveReason,
        createdAt: s.createdAt.toISOString(),
      }));
      const latestBySlot = new Map<string, AccountabilitySignoff>();
      for (const s of signoffs) latestBySlot.set(slotKey(s.laneKey, s.roleKey), s);

      const required = participants.filter((p) => p.required);
      const completedCount = required.filter((p) => isParticipantSatisfied(p.state)).length;
      const percentComplete = required.length === 0 ? 100 : Math.round((completedCount / required.length) * 100);

      // Every gap names the SLOT it came from (lane + responsibility + state) so the
      // banner and the table below it are two views of one list, not two lists.
      const gaps = computeAccountabilityGaps(participants, [...latestBySlot.values()]);

      return { taskId, requiredCount: required.length, completedCount, percentComplete, participants, signoffs, gaps };
    });
  }
}
