import { named } from './named.js';
import { N, obj, S, SA } from '../builtinToolSchema.js';

export const reviewTools = named({
  'recruiter.rewrite_bullets': {
    description: 'Rewrite the weak bullets into "accomplished [X] as measured by [Y], by doing [Z]". A deterministic pass picks which lines are worth rewriting and what numbers the résumé already contains; ONE model call rewrites only those; then every rewrite is CHECKED against the document and discarded if it asserts a figure the résumé does not contain. Each result carries the original, the rewrite, and the parts still missing — re-measured from the text, never the model\'s claim. When `missing` still lists "Y", ask the person for the number rather than supplying one: that is the tool working, not failing.',
    parameters: obj({ resumeText: S, limit: N }, ['resumeText']),
    mutates: false,
  },
  'recruiter.merge_bullets': {
    description: 'Merge near-duplicate bullets across two or more versions of one résumé, and write the merged wording. The candidate groups come from the same deterministic consolidation the measuring tool uses, so nothing is grouped on a hunch; the model only chooses words, and a merged line asserting a number that appears in none of its variants is discarded in favour of the strongest existing variant. `uniqueBullets` comes back untouched — those exist in a single source and are exactly what a hand-merge loses.',
    parameters: obj({ resumeTexts: SA }, ['resumeTexts']),
    mutates: false,
  },
  'recruiter.grade_resume': {
    description: 'Grade a résumé TWICE — once by counting and once by reading — on the same five categories, and report both with the specific gaps that cost the points. Returns the measured score (stable across calls, a count over the document) beside the model\'s score (perceptive, and it moves), the per-category delta, and a plain statement of where the two disagree. Report the disagreement rather than averaging it: the places the two readings diverge are the places worth looking. Pass jobDescription to grade against a specific posting.',
    parameters: obj({ resumeText: S, jobDescription: S }, ['resumeText']),
    mutates: false,
  },
  'recruiter.review_queue': {
    description: 'The workspace\'s résumé review queue: every request for feedback, its status (open / in_review / answered / closed), when it was last spoken in, and how much of it this person has not read. Call it to answer "what is waiting on me?" before starting anything new — a review request that has sat open for a week is the most expensive thing on this list. Filter with status to see only one column of the queue.',
    parameters: obj({ status: S }),
    mutates: false,
  },
  'recruiter.review_thread': {
    description: 'Read ONE review request in full: the exact résumé text as it stood when the question was asked, the job description it was asked against, the measured score at that moment, and every message since. The document is frozen at request time on purpose — a reviewer answering about a paragraph the person edited afterwards produces a transcript that reads as nonsense. Read the whole thread before adding to it.',
    parameters: obj({ reviewId: S }, ['reviewId']),
    mutates: false,
  },
  'recruiter.request_review': {
    description: 'Ask for feedback on a résumé — opens a review thread in this workspace that a colleague (or the model) can answer, and that stays open until somebody closes it. Pass reviewerUserIds to put named people on it immediately; leave it empty to post to the shared queue. The résumé text is stored with the request, so confirm with the person that this is the version they want reviewed before calling: it becomes the frozen document the whole thread argues about.',
    parameters: obj({ title: S, resumeText: S, jobDescription: S, note: S, reviewerUserIds: SA }, ['title', 'resumeText']),
    mutates: true,
  },
  'recruiter.answer_review': {
    description: 'Answer a review request, and optionally move its status in the same call (in_review when you pick it up, answered when you have said your piece, closed when it is done). Answering JOINS the thread, so everything said afterwards reaches you. This is written under the caller\'s name and another person reads it: show them the exact wording and get approval before calling.',
    parameters: obj({ reviewId: S, body: S, status: S }, ['reviewId', 'body']),
    mutates: true,
  },
  'recruiter.ai_review_resume': {
    description: 'Post the graded read into a review thread as a message anybody can argue with. It grades the FROZEN document from the request rather than anything you pass in, so the model and every human reviewer are demonstrably reading the same words, and it moves an untouched request to in_review. Use it to give a waiting request a first substantive answer within seconds — then let a person disagree with it in the next message, which is the whole reason this is a thread and not a report.',
    parameters: obj({ reviewId: S }, ['reviewId']),
    mutates: true,
  },
  'recruiter.publish_job': {
    description: 'Publish an OPEN job posting to the connected job boards you name (up to 10), and answer with each board\'s verdict and the posting\'s full distribution list. It puts the workspace\'s name on a public board, so confirm the posting and the boards with the person before calling. Boards that already confirmed the posting are skipped.',
    parameters: obj({ postingId: S, connectorKeys: SA }, ['postingId', 'connectorKeys']),
    mutates: true,
  },
});
