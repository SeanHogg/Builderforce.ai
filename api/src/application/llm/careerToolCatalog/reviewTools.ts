import { reviewTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * The MODEL-ASSISTED half (see `application/career/resumeAi.ts`): résumé rewriting,
 * grading, the review queue/threads and job-board publishing. Every row replays its route.
 */
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { num, str } from '../builtinToolSchema';
import { requireResume, requireText, strArray } from './helpers';

// Every row elsewhere in the catalog measures and refuses to write, for the reason set
// out at the top of `careerToolCatalog.ts`: the caller is a language model, and a tool
// that writes the paragraph does the caller's job worse. These eight are the exception
// that proves it, and they are the exception for a specific reason — each one needs a
// SECOND model call whose inputs are the deterministic reading, and needs the answer
// VERIFIED against the source document before anyone sees it. Neither of those is
// something the calling model can do for itself mid-conversation: it cannot check its
// own rewrite against a metric it is at that moment inventing.
//
// So the split holds. `recruiter.optimize_resume` still says WHICH lines fail and why;
// `recruiter.rewrite_bullets` returns candidate wording that has already been checked
// for fabricated numbers, and reports the parts it honestly could not supply. They are
// complementary calls, not competing ones.
//
// All eight replay their route rather than reaching into the services directly, so the
// tenant scoping, the plan resolution, the BYO account and the usage metering are the
// route's — one implementation, not two.
export const REVIEW_TOOLS: BuiltinTool[] = [
  {
    ...definitions['recruiter.rewrite_bullets'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', '/api/career-ai/rewrite-bullets', {
      resumeText: requireResume(a.resumeText),
      ...(a.limit == null ? {} : { limit: num(a.limit) }),
    }),
  },
  {
    ...definitions['recruiter.merge_bullets'],
    run: async (ctx, a) => {
      const texts = strArray(a.resumeTexts).filter((text) => text.length >= 40);
      if (texts.length < 2) throw new Error('Pass at least two résumé texts to merge. With one, call recruiter.rewrite_bullets instead.');
      return replayRoute(ctx, 'POST', '/api/career-ai/merge-bullets', { resumeTexts: texts });
    },
  },
  {
    ...definitions['recruiter.grade_resume'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', '/api/career-ai/grade', {
      resumeText: requireResume(a.resumeText),
      ...(str(a.jobDescription).trim() ? { jobDescription: str(a.jobDescription) } : {}),
    }),
  },
  {
    ...definitions['recruiter.review_queue'],
    run: async (ctx, a) => {
      const status = str(a.status).trim();
      return replayRoute(ctx, 'GET', `/api/career-ai/reviews${status ? `?status=${encodeURIComponent(status)}` : ''}`);
    },
  },
  {
    ...definitions['recruiter.review_thread'],
    run: async (ctx, a) => replayRoute(ctx, 'GET', `/api/career-ai/reviews/${encodeURIComponent(requireText(a.reviewId, 'reviewId', 1))}`),
  },
  {
    ...definitions['recruiter.request_review'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', '/api/career-ai/reviews', {
      title: requireText(a.title, 'title', 3),
      resumeText: requireResume(a.resumeText),
      ...(str(a.jobDescription).trim() ? { jobDescription: str(a.jobDescription) } : {}),
      ...(str(a.note).trim() ? { note: str(a.note) } : {}),
      ...(strArray(a.reviewerUserIds).length ? { reviewerUserIds: strArray(a.reviewerUserIds) } : {}),
    }),
  },
  {
    ...definitions['recruiter.answer_review'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/career-ai/reviews/${encodeURIComponent(requireText(a.reviewId, 'reviewId', 1))}`, {
      body: requireText(a.body, 'body', 10),
      ...(str(a.status).trim() ? { status: str(a.status) } : {}),
    }),
  },
  {
    ...definitions['recruiter.ai_review_resume'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/career-ai/reviews/${encodeURIComponent(requireText(a.reviewId, 'reviewId', 1))}/ai`, {}),
  },
  {
    ...definitions['recruiter.publish_job'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/ats/postings/${encodeURIComponent(requireText(a.postingId, 'postingId', 1))}/distributions`, {
      connectorKeys: strArray(a.connectorKeys),
    }),
  },
];
