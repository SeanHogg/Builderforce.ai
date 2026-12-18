import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * WorkDeltaService — the single, modality-agnostic path for turning "a chat turn
 * changed code" into VISIBLE work.
 *
 * The problem it solves: an operator "just starts typing" in any surface (VS Code,
 * web Brain, an MCP client, the CLI, a cloud agent) and code gets added — but until
 * now that landed with ZERO project visibility. This service records the change as a
 * classified delta (improvement | fix | bug) in the `work_deltas` provenance ledger
 * AND mints an associated ticket so the work shows up on the board. When the change
 * came from a Brain chat, the ticket is tied back to that conversation via the
 * existing chat↔ticket lineage (link_type='created').
 *
 * DRY: every surface reaches this through ONE built-in MCP tool (`tickets.from_delta`
 * in builtinMcpService) — the gateway advertises that tool to the web Brain, VS Code
 * and external MCP clients alike, and the cloud agent loop calls it too. There is no
 * per-client copy of this logic.
 *
 * The minted ticket is opened in the `in_review` lane: the code exists (it was just
 * written) but is not yet merged/deployed.
 *
 * WHAT COMPLETES IT. For a long time this docblock claimed the merge/deploy wiring
 * "(githubWebhookRoutes / repoRoutes finalize) flips it to Done once it ships" — and
 * that wiring did not exist. Nothing anywhere moved a delta ticket out of `in_review`,
 * so every ticket this service ever minted sat at 50% on the board permanently, and
 * the tool description told the model (and so the user) otherwise. Both completers are
 * real now, and they cover the two ways a change can actually land:
 *
 *   - THE RUN SHIPPED IT. A Brain run that pushes to the base branch and verifies it
 *     landed holds first-hand evidence, and closes its own linked ticket then and there
 *     (`shippedToBaseBranch` → `completeShippedTickets` in brainRunStore).
 *   - A PULL REQUEST SHIPPED IT. A change left on a branch is merged later, by a PR the
 *     run never sees, so the merge webhook is the only thing that can know. It resolves
 *     the merged PR back to this ticket by an EXACT identity — the `task_id` recorded on
 *     the PR row, a ticket branch this platform itself named, or the working branch
 *     recorded for the ticket (`tasks.git_branch` / `repo_branches` / `task_repo_bindings`,
 *     so a delta left on ANY branch and merged by a PR that names no ticket still
 *     completes) — and completes it only when the ticket is a delta ticket still in
 *     `in_review`
 *     (`completeDeltaTicketsOnMerge`, called from `githubWebhookRoutes`).
 *   - A DIRECT PUSH TO THE DEFAULT BRANCH SHIPPED IT (a person, another session, a later
 *     run — no PR at all). The push webhook closes the ticket when a commit message names
 *     it, or when the pushed commits cover EVERY file the delta recorded and no other
 *     candidate records the identical set (`completeDeltaTicketsOnPush`).
 *
 * The merge path deliberately never matches the delta's `files[]` against the PR's:
 * overlapping files are the norm on an active repo, and a wrongly-closed ticket is worse
 * than a stale one — it is invisible. The push path admits files only as FULL coverage,
 * disambiguated, after the delta was recorded (see its module header).
 */
import { and, eq, sql } from 'drizzle-orm';
import { isClosedTaskStatus } from '@builderforce/agent-loop';
import { workDeltas, tasks as tasksTable, projects as projectsTable } from '../../infrastructure/database/schema';
import { resolveSegment } from '../../infrastructure/auth/segmentResolver';
import { TaskService } from '../task/TaskService';
import { ProjectService } from '../project/ProjectService';
import { TaskRepository } from '../../infrastructure/repositories/TaskRepository';
import { ProjectRepository } from '../../infrastructure/repositories/ProjectRepository';
import { ChatTicketService } from '../brain/ChatTicketService';
import type { ChatLinkOutcome } from '../brain/chatTicketTypes';
import { recordActivity, resolveActorByRef } from '../activity/activityLog';
import { TaskPriority, TaskStatus } from '../../domain/shared/types';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { taskCreatedHook } from '../task/taskCreationHook';
import { advertisedName } from '../llm/toolNaming';
import { errorMessageOf } from '../../domain/shared/errors';

export const DELTA_KINDS = ['improvement', 'fix', 'bug'] as const;
export type DeltaKind = (typeof DELTA_KINDS)[number];

export interface RecordDeltaInput {
  projectId: number;
  /** Short one-line title of what changed (becomes the ticket title). */
  summary: string;
  /** Longer description of the change (becomes the ticket body). */
  detail?: string | null;
  /** Classification; derived from summary+detail when omitted. */
  kind?: DeltaKind;
  /** Files the change touched (string[]) — provenance + insight surfaces. */
  files?: string[];
  /** Interaction surface: 'ide' | 'web' | 'mcp' | 'cli' | 'cloud'. */
  modality?: string;
  /** Brain chat that produced the change (ties the ticket to the conversation). */
  chatId?: number | null;
  /** The identity the chat-access guard checks for `chatId` (see `chatAccessUserFor`);
   *  omitted ⇒ the recording `userId`. */
  chatAccessUserId?: string | null;
  /** Existing project ticket that already tracks this change. Reused, never duplicated. */
  taskId?: number | null;
  /** Parent ticket (typically the chat's one open Epic) a NEWLY-minted ticket is filed
   *  under, so the parent's progress rolls it up. Ignored when the delta attaches to an
   *  existing ticket — an existing ticket is never re-parented. Must be an active ticket
   *  in the same tenant and project. */
  parentTaskId?: number | null;
  /** User id or agent ref that authored the turn. */
  createdBy?: string | null;
  /** Create+link a ticket for the delta (default true). When false, only the
   *  provenance row is written (e.g. a trivial edit not worth a board item). */
  createTicket?: boolean;
}

export interface RecordDeltaResult {
  deltaId: number;
  kind: DeltaKind;
  taskId: number | null;
  taskKey: string | null;
  /** True when the delta was attached to an already-existing project ticket. */
  deduped: boolean;
  /** What became of the chat link, when a chat was named and a ticket exists — a refused
   *  or failed link is said here instead of vanishing. */
  chatLink?: ChatLinkOutcome;
}

/**
 * A delta that would MINT a ticket for no recorded change. Measured on VS Code chats #273
 * and #275: the run's auto-capture opened "Code change from Brain chat #273" with no
 * files, before the session had written anything, and the empty ticket sat `in_review`
 * on the board. A ticket for a change is minted once there is a change to name; until
 * then the call is refused with what to do instead — a failed result, so the caller's
 * backstop retries at settle time with the files it then holds.
 */
export interface DeltaRefusal {
  ok: false;
  recorded: false;
  reason: 'no_changed_files';
  error: string;
}

export const NO_CHANGED_FILES_ERROR =
  'No ticket was created: this delta names no changed files, so there is no change to record yet. '
  + `Call ${advertisedName('tickets.from_delta')} AFTER a write succeeds, passing files: [the paths you changed] — `
  + 'or pass taskId to attach to the ticket that already tracks this work.';

/** Match the same project + normalized-title idempotency contract as tasks.create. */
function normalizedTitle(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

async function existingTaskForDelta(
  db: Db,
  tenantId: number,
  projectId: number,
  summary: string,
  taskId?: number | null,
): Promise<{ id: number; key: string; status: string | null } | null> {
  // Task titles are capped at 500 characters when created below, so compare the
  // same representation. Whitespace/case normalization mirrors tasks.create.
  const title = normalizedTitle(summary.slice(0, 500));
  const [row] = await db
    .select({ id: tasksTable.id, key: tasksTable.key, status: tasksTable.status })
    .from(tasksTable)
    .innerJoin(projectsTable, eq(projectsTable.id, tasksTable.projectId))
    .where(and(
      eq(tasksTable.projectId, projectId),
      eq(tasksTable.archived, false),
      eq(projectsTable.tenantId, tenantId),
      taskId != null
        ? eq(tasksTable.id, taskId)
        : sql`lower(regexp_replace(btrim(${tasksTable.title}), '[[:space:]]+', ' ', 'g')) = ${title}`,
    ))
    .limit(1);
  return row ? { id: Number(row.id), key: row.key, status: row.status ?? null } : null;
}

/**
 * Deterministic classifier: repair language → 'fix', defect language → 'bug',
 * everything else → 'improvement'. Callers usually pass an explicit `kind` (the
 * agent decides), so this is only the fallback — no LLM round-trip on the hot path.
 */
export function classifyDelta(summary: string, detail?: string | null): DeltaKind {
  const t = `${summary} ${detail ?? ''}`.toLowerCase();
  const defect = /\b(bug|broken|crash(e[ds])?|regression|throw(s|n)?|exception|null ?pointer|npe|stack ?trace|fail(s|ed|ing)?|error|incorrect|wrong|unexpected)\b/.test(t);
  if (defect) {
    const repaired = /\b(fix(ed|es)?|resolv(e|ed|es)|repair(ed)?|patch(ed)?|correct(ed)?|address(ed)?|handle[ds]?)\b/.test(t);
    return repaired ? 'fix' : 'bug';
  }
  return 'improvement';
}

/** A bug gets HIGH priority (something is broken); fixes/improvements MEDIUM. */
function priorityForKind(kind: DeltaKind): TaskPriority {
  return kind === 'bug' ? TaskPriority.HIGH : TaskPriority.MEDIUM;
}

export class WorkDeltaService {
  private readonly tasks: TaskService;
  private readonly projects: ProjectService;
  private readonly chatTickets: ChatTicketService;

  constructor(private readonly db: Db, private readonly env: Env) {
    const taskRepo = new TaskRepository(db);
    const projectRepo = new ProjectRepository(db);
    // Creation attribution — see `activity/taskCreated.ts`. Without the hook a delta
    // capture minted a ticket nobody could attribute.
    this.tasks = new TaskService(taskRepo, projectRepo, undefined, undefined, undefined, undefined, undefined, taskCreatedHook(db, env));
    this.projects = new ProjectService(projectRepo);
    this.chatTickets = new ChatTicketService(db, env);
  }

  /**
   * Record a code delta and (by default) mint the associated ticket.
   * Tenant-scoped via the project ownership check inside TaskService.createTask.
   */
  async record(tenantId: number, userId: string | null, input: RecordDeltaInput): Promise<RecordDeltaResult | DeltaRefusal> {
    const summary = input.summary.trim();
    if (!summary) throw new Error('summary is required');
    const kind: DeltaKind = input.kind && DELTA_KINDS.includes(input.kind)
      ? input.kind
      : classifyDelta(summary, input.detail);
    // Typed `string[]`: the one caller (the `tickets.from_delta` tool) receives it schema-coerced.
    const files = input.files;
    const createdBy = input.createdBy ?? userId ?? null;
    const modality = (input.modality ?? 'unknown').slice(0, 32);
    const seg = await resolveSegment(this.db, tenantId).catch(() => null);

    let taskId: number | null = null;
    let taskKey: string | null = null;
    let deduped = false;
    let chatLink: ChatLinkOutcome | undefined;

    if (input.createTicket !== false) {
      // A chat may create/assign the ticket first and then record the code delta.
      // Reuse that ticket under the same idempotency rule as tasks.create instead
      // of minting a second task for the same work (the Brain/VSIX duplicate path).
      const existing = await existingTaskForDelta(this.db, tenantId, input.projectId, summary, input.taskId);
      if (input.taskId != null && !existing) {
        throw new Error(`taskId ${input.taskId} is not an active ticket in project ${input.projectId}`);
      }
      if (existing) {
        taskId = existing.id;
        taskKey = existing.key;
        deduped = true;
      } else if (!files || files.length === 0) {
        // Nothing changed yet — never mint (and never write a provenance row for) an empty change.
        return { ok: false, recorded: false, reason: 'no_changed_files', error: NO_CHANGED_FILES_ERROR };
      } else {
        // The parent must be an active ticket on THIS project in THIS tenant — the same
        // id-scoped lookup that validates `taskId` above — and its lane must still be open:
        // filing new work under a done/cancelled epic would silently reopen its progress.
        const parentTaskId = input.parentTaskId ?? null;
        if (parentTaskId != null) {
          const parent = await existingTaskForDelta(this.db, tenantId, input.projectId, summary, parentTaskId);
          if (!parent) {
            throw new Error(`parentTaskId ${parentTaskId} is not an active ticket in project ${input.projectId}`);
          }
          if (isClosedTaskStatus(parent.status)) {
            throw new Error(`parentTaskId ${parentTaskId} is closed (status ${parent.status}) in project ${input.projectId}`);
          }
        }
        const bodyParts: string[] = [];
        if (input.detail) bodyParts.push(input.detail);
        if (files && files.length) bodyParts.push(`\n\nFiles touched:\n${files.map((f) => `- ${f}`).join('\n')}`);
        bodyParts.push(`\n\n_Auto-captured from a ${modality} chat delta (${kind})._`);
        // The change is already written — open it in review, pending merge/deploy.
        const created = await this.tasks.createTask({
          projectId: input.projectId,
          title: summary.slice(0, 500),
          description: bodyParts.join(''),
          priority: priorityForKind(kind),
          ...(parentTaskId != null ? { parentTaskId } : {}),
        }, tenantId);
        taskId = Number(created.id);
        taskKey = created.key;
        // Place it in the review lane WITHOUT firing the lane's autonomous agent —
        // the work exists; it just needs to ship. Direct status write (no lifecycle
        // side-effects) keeps this off the auto-run path.
        await this.db.update(tasksTable).set({ status: TaskStatus.IN_REVIEW, updatedAt: new Date() }).where(eq(tasksTable.id, taskId));
      }

      // Tie the ticket back to the conversation. An existing ticket is linked,
      // while a ticket minted by this delta is marked as created by the chat.
      // Best-effort lineage: never fail the delta on a link error, but SAY it — a refused
      // link (`{ error }`) used to vanish because the `.catch` only saw throws.
      if (input.chatId != null) {
        const chatId = input.chatId;
        const linkType = deduped ? 'linked' as const : 'created' as const;
        const accessAs = input.chatAccessUserId !== undefined ? input.chatAccessUserId : userId;
        try {
          const linked = await this.chatTickets.linkTicket(tenantId, chatId, accessAs, { kind: 'task', ref: String(taskId), linkType, createdBy });
          chatLink = 'error' in linked ? { linked: false, chatId, reason: linked.error } : { linked: true, chatId, linkType };
        } catch (error) {
          reportCaughtError(error, { source: "application/delta/WorkDeltaService.ts", operation: "record" });
          chatLink = { linked: false, chatId, reason: errorMessageOf(error) };
        }
      }
    }

    const [row] = await this.db.insert(workDeltas).values({
      tenantId,
      segmentId: seg ?? undefined,
      projectId: input.projectId,
      taskId: taskId ?? undefined,
      chatId: input.chatId ?? undefined,
      modality,
      kind,
      summary: summary.slice(0, 2000),
      detail: input.detail ?? undefined,
      files: files ?? undefined,
      createdBy: createdBy ?? undefined,
    }).returning({ id: workDeltas.id });

    // Unified audit stream: a code change, attributed to its author (human, hire,
    // or agent — resolved from the createdBy ref). Fully best-effort: a failure in
    // actor resolution or the audit write must never fail the delta.
    try {
      const actor = await resolveActorByRef(this.env, this.db, tenantId, createdBy);
      await recordActivity(this.env, this.db, {
        tenantId,
        segmentId: seg ?? null,
        projectId: input.projectId,
        actor,
        verb: 'code.changed',
        targetType: taskId != null ? 'task' : 'project',
        targetId: taskId ?? input.projectId,
        targetLabel: summary.slice(0, 300),
        summary: `${kind}: ${summary.slice(0, 200)}`,
        metadata: { kind, modality, files: files ?? [], deltaId: row!.id, taskKey },
      });
    } catch (error) { /* audit is best-effort — never fail the delta on it */ 
      reportCaughtError(error, { source: "application/delta/WorkDeltaService.ts", operation: "record" });
    }

    return { deltaId: row!.id, kind, taskId, taskKey, deduped, ...(chatLink ? { chatLink } : {}) };
  }
}
