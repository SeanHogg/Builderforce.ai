/**
 * delta built-in tools — the `delta` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { reportCaughtError, reportedFallback } from '../../observability/caughtErrorReporter';
import { TaskPriority } from '../../../domain/shared/types';
import { chatAccessUserFor } from '../../brain/chatTicketAccess';
import { WorkDeltaService, type DeltaKind } from '../../delta/WorkDeltaService';
import { ValidationService, type ReviewVerdict, type ReviewGapInput } from '../../validation/ValidationService';
import { publishReviewToPr } from '../../validation/publishReviewToPr';
import { resolveTaskPrTarget } from '../../checks/publishTaskVerdict';
import { B, N, num, obj, S, str, type Json } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg, syncIdField } from '../builtinToolIds';

export const DELTA_TOOLS: BuiltinTool[] = [
  // ---- Work-delta capture + Validator review (0270) ----
  {
    tool: 'tickets.from_delta', mutates: true,
    description: 'Record a code CHANGE you just made as a classified work delta so it is visible on the board. If an existing ticket already tracks the work, pass taskId and the delta attaches to it without creating a duplicate; otherwise an associated ticket is opened. kind: improvement (new/better behaviour) | fix (repaired something) | bug (a defect you are logging). Pass files you touched — a new ticket is only opened for a delta that names at least one changed file, so call it AFTER the write — and, when working in a Brain chat, the chatId so the ticket is tied back to this conversation; pass parentTaskId to file a newly-opened ticket under an open epic (ignored when the delta attaches to an existing ticket). A newly-created ticket opens in review and completes automatically when the change is merged + deployed.',
    parameters: obj({
      projectId: N, summary: S, detail: S,
      kind: { type: 'string', enum: ['improvement', 'fix', 'bug'] },
      files: { type: 'array', items: S }, modality: S, chatId: N, taskId: N,
      parentTaskId: N, createTicket: B,
    }, ['projectId', 'summary']),
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('work-delta recording requires the worker env');
      // `files` arrives as an array — `prepareBuiltinToolArgs` reads JSON/list text into one.
      const files = a.files != null ? (a.files as unknown[]).map(str) : undefined;
      const deltaChatId = a.chatId != null ? idArg(a.chatId, 'chatId') : null;
      const recorded = await new WorkDeltaService(ctx.db, ctx.env).record(ctx.tenantId, ctx.userId ?? null, {
        // The chat-access identity, decided from the trusted caller (a cloud agent reaches its own host chat).
        ...(deltaChatId != null ? { chatAccessUserId: chatAccessUserFor(ctx, deltaChatId) } : {}),
        projectId: idArg(a.projectId, 'projectId'),
        summary: str(a.summary),
        detail: a.detail != null ? str(a.detail) : null,
        kind: a.kind != null ? (str(a.kind) as DeltaKind) : undefined,
        files,
        modality: a.modality != null ? str(a.modality) : 'mcp',
        chatId: deltaChatId,
        taskId: a.taskId != null ? idArg(a.taskId, 'taskId') : null,
        parentTaskId: a.parentTaskId != null ? idArg(a.parentTaskId, 'parentTaskId') : null,
        createdBy: ctx.userId ?? null,
        createTicket: typeof a.createTicket === 'boolean' ? a.createTicket : true,
      });
      // A delta naming no changed files is refused, not minted (WorkDeltaService `DeltaRefusal`).
      if ('ok' in recorded) return recorded;
      // `syncId`: the ticket the delta landed on, as the ONE id field (platform.md typed entity ids §5).
      return { ...recorded, ...syncIdField(recorded.taskId) };
    },
  },
  {
    tool: 'reviews.record', mutates: true,
    description: 'Report the outcome of reviewing a Done work item against the codebase (Validator agent). verdict: complete (the delivered code fully satisfies the ticket) | gaps (work is missing). For every gap, pass an entry in gaps[] — each becomes a first-class GAP task tied back to the reviewed item so it is scheduled, not lost. When a gap is about a SPECIFIC line of code, set path (repo-relative) and line: those gaps are posted as inline comments on the pull request, anchored to that line, so the reviewer sees them against the code. Omit path/line for gaps about missing work ("no tests added") — they go in the review summary instead, which is equally visible. Provide a one-paragraph summary of what you checked. A Done item may be reviewed repeatedly; each call is one recorded pass.',
    parameters: obj({
      taskId: N,
      verdict: { type: 'string', enum: ['complete', 'gaps'] },
      summary: S,
      reviewerRef: S,
      gaps: {
        type: 'array',
        items: obj({
          title: S,
          detail: S,
          priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
          path: { type: 'string', description: 'Repo-relative file path this gap is about, e.g. src/api/handler.ts. Only set it if the file is part of this change.' },
          line: { type: 'number', description: 'Line number in the changed file that the gap refers to.' },
        }, ['title']),
      },
    }, ['taskId']),
    run: async (ctx, a) => {
      const gaps: ReviewGapInput[] = Array.isArray(a.gaps)
        ? (a.gaps as Json[]).map((g) => ({
            title: str(g.title),
            detail: g.detail != null ? str(g.detail) : null,
            priority: g.priority != null ? (str(g.priority) as TaskPriority) : undefined,
            path: g.path != null ? str(g.path) : null,
            line: g.line != null ? num(g.line) : null,
          }))
        : [];
      const taskId = idArg(a.taskId, 'taskId');
      const summary = a.summary != null ? str(a.summary) : null;
      // PRD 23 §5.2: the review records the PR head it was made against (best-effort —
      // a task with no open PR simply has none) and the execution that produced it.
      const reviewedHeadSha = ctx.env
        ? await resolveTaskPrTarget(ctx.env, ctx.db, ctx.tenantId, taskId)
          .then((r) => (r.ok ? r.target.headSha : null)).catch(reportedFallback(null, { source: 'application/llm/builtin/deltaTools.ts', operation: 'resolveReviewedHeadSha', context: { taskId } }))
        : null;
      const result = await new ValidationService(ctx.db).recordReview(ctx.tenantId, {
        taskId,
        verdict: a.verdict != null ? (str(a.verdict) as ReviewVerdict) : undefined,
        summary,
        reviewerRef: a.reviewerRef != null ? str(a.reviewerRef) : (ctx.userId ?? null),
        gaps,
        executionId: ctx.executionId ?? null,
        reviewedHeadSha,
      }, ctx.env);

      // Publish the review onto the ticket's pull request. This is the point of
      // the whole review: a verdict that lives only in Builderforce is invisible
      // to whoever is actually deciding whether to merge.
      //
      // Best-effort and after the fact — the review is already durably recorded
      // above, and a GitHub outage must not fail the tool call or lose the gaps.
      if (ctx.env) {
        await publishReviewToPr(ctx.env, ctx.db, ctx.tenantId, taskId, {
          verdict: result.verdict,
          summary,
          gaps,
          reviewerRef: a.reviewerRef != null ? str(a.reviewerRef) : (ctx.userId ?? null),
        }).catch((error) => { /* best-effort */
          reportCaughtError(error, { source: "application/llm/builtinMcpService.ts", operation: "CATALOG" });
        });
      }
      return result;
    },
  },
];
