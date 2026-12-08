/**
 * The MODEL-ASSISTED half (see `application/career/resumeAi.ts`): résumé rewriting,
 * grading, the review queue/threads and job-board publishing. Every row replays its route.
 */
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { N, num, obj, S, SA, str } from '../builtinToolSchema';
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
    tool: 'recruiter.rewrite_bullets',
    mutates: false,
    description: 'Rewrite the weak bullets into "accomplished [X] as measured by [Y], by doing [Z]". A deterministic pass picks which lines are worth rewriting and what numbers the résumé already contains; ONE model call rewrites only those; then every rewrite is CHECKED against the document and discarded if it asserts a figure the résumé does not contain. Each result carries the original, the rewrite, and the parts still missing — re-measured from the text, never the model\'s claim. When `missing` still lists "Y", ask the person for the number rather than supplying one: that is the tool working, not failing.',
    parameters: obj({ resumeText: S, limit: N }, ['resumeText']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', '/api/career-ai/rewrite-bullets', {
      resumeText: requireResume(a.resumeText),
      ...(a.limit == null ? {} : { limit: num(a.limit) }),
    }),
  },
  {
    tool: 'recruiter.merge_bullets',
    mutates: false,
    description: 'Merge near-duplicate bullets across two or more versions of one résumé, and write the merged wording. The candidate groups come from the same deterministic consolidation the measuring tool uses, so nothing is grouped on a hunch; the model only chooses words, and a merged line asserting a number that appears in none of its variants is discarded in favour of the strongest existing variant. `uniqueBullets` comes back untouched — those exist in a single source and are exactly what a hand-merge loses.',
    parameters: obj({ resumeTexts: SA }, ['resumeTexts']),
    run: async (ctx, a) => {
      const texts = strArray(a.resumeTexts).filter((text) => text.length >= 40);
      if (texts.length < 2) throw new Error('Pass at least two résumé texts to merge. With one, call recruiter.rewrite_bullets instead.');
      return replayRoute(ctx, 'POST', '/api/career-ai/merge-bullets', { resumeTexts: texts });
    },
  },
  {
    tool: 'recruiter.grade_resume',
    mutates: false,
    description: 'Grade a résumé TWICE — once by counting and once by reading — on the same five categories, and report both with the specific gaps that cost the points. Returns the measured score (stable across calls, a count over the document) beside the model\'s score (perceptive, and it moves), the per-category delta, and a plain statement of where the two disagree. Report the disagreement rather than averaging it: the places the two readings diverge are the places worth looking. Pass jobDescription to grade against a specific posting.',
    parameters: obj({ resumeText: S, jobDescription: S }, ['resumeText']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', '/api/career-ai/grade', {
      resumeText: requireResume(a.resumeText),
      ...(str(a.jobDescription).trim() ? { jobDescription: str(a.jobDescription) } : {}),
    }),
  },
  {
    tool: 'recruiter.review_queue',
    mutates: false,
    description: 'The workspace\'s résumé review queue: every request for feedback, its status (open / in_review / answered / closed), when it was last spoken in, and how much of it this person has not read. Call it to answer "what is waiting on me?" before starting anything new — a review request that has sat open for a week is the most expensive thing on this list. Filter with status to see only one column of the queue.',
    parameters: obj({ status: S }),
    run: async (ctx, a) => {
      const status = str(a.status).trim();
      return replayRoute(ctx, 'GET', `/api/career-ai/reviews${status ? `?status=${encodeURIComponent(status)}` : ''}`);
    },
  },
  {
    tool: 'recruiter.review_thread',
    mutates: false,
    description: 'Read ONE review request in full: the exact résumé text as it stood when the question was asked, the job description it was asked against, the measured score at that moment, and every message since. The document is frozen at request time on purpose — a reviewer answering about a paragraph the person edited afterwards produces a transcript that reads as nonsense. Read the whole thread before adding to it.',
    parameters: obj({ reviewId: S }, ['reviewId']),
    run: async (ctx, a) => replayRoute(ctx, 'GET', `/api/career-ai/reviews/${encodeURIComponent(requireText(a.reviewId, 'reviewId', 1))}`),
  },
  {
    tool: 'recruiter.request_review',
    mutates: true,
    description: 'Ask for feedback on a résumé — opens a review thread in this workspace that a colleague (or the model) can answer, and that stays open until somebody closes it. Pass reviewerUserIds to put named people on it immediately; leave it empty to post to the shared queue. The résumé text is stored with the request, so confirm with the person that this is the version they want reviewed before calling: it becomes the frozen document the whole thread argues about.',
    parameters: obj({ title: S, resumeText: S, jobDescription: S, note: S, reviewerUserIds: SA }, ['title', 'resumeText']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', '/api/career-ai/reviews', {
      title: requireText(a.title, 'title', 3),
      resumeText: requireResume(a.resumeText),
      ...(str(a.jobDescription).trim() ? { jobDescription: str(a.jobDescription) } : {}),
      ...(str(a.note).trim() ? { note: str(a.note) } : {}),
      ...(strArray(a.reviewerUserIds).length ? { reviewerUserIds: strArray(a.reviewerUserIds) } : {}),
    }),
  },
  {
    tool: 'recruiter.answer_review',
    mutates: true,
    description: 'Answer a review request, and optionally move its status in the same call (in_review when you pick it up, answered when you have said your piece, closed when it is done). Answering JOINS the thread, so everything said afterwards reaches you. This is written under the caller\'s name and another person reads it: show them the exact wording and get approval before calling.',
    parameters: obj({ reviewId: S, body: S, status: S }, ['reviewId', 'body']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/career-ai/reviews/${encodeURIComponent(requireText(a.reviewId, 'reviewId', 1))}`, {
      body: requireText(a.body, 'body', 10),
      ...(str(a.status).trim() ? { status: str(a.status) } : {}),
    }),
  },
  {
    tool: 'recruiter.ai_review_resume',
    mutates: true,
    description: 'Post the graded read into a review thread as a message anybody can argue with. It grades the FROZEN document from the request rather than anything you pass in, so the model and every human reviewer are demonstrably reading the same words, and it moves an untouched request to in_review. Use it to give a waiting request a first substantive answer within seconds — then let a person disagree with it in the next message, which is the whole reason this is a thread and not a report.',
    parameters: obj({ reviewId: S }, ['reviewId']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/career-ai/reviews/${encodeURIComponent(requireText(a.reviewId, 'reviewId', 1))}/ai`, {}),
  },
  {
    tool: 'recruiter.publish_job',
    mutates: true,
    description: 'Publish an OPEN job posting to the connected job boards you name (up to 10), and answer with each board\'s verdict and the posting\'s full distribution list. It puts the workspace\'s name on a public board, so confirm the posting and the boards with the person before calling. Boards that already confirmed the posting are skipped.',
    parameters: obj({ postingId: S, connectorKeys: SA }, ['postingId', 'connectorKeys']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/ats/postings/${encodeURIComponent(requireText(a.postingId, 'postingId', 1))}/distributions`, {
      connectorKeys: strArray(a.connectorKeys),
    }),
  },
];
