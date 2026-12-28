import { deltaTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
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
import { num, str, type Json } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg, syncIdField } from '../builtinToolIds';

export const DELTA_TOOLS: BuiltinTool[] = [
  // ---- Work-delta capture + Validator review (0270) ----
  {
    ...definitions['tickets.from_delta'],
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
    ...definitions['reviews.record'],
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
