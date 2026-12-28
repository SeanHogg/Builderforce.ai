import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const deltaTools = named({
  'tickets.from_delta': {
    description: 'Record a code CHANGE you just made as a classified work delta so it is visible on the board. If an existing ticket already tracks the work, pass taskId and the delta attaches to it without creating a duplicate; otherwise an associated ticket is opened. kind: improvement (new/better behaviour) | fix (repaired something) | bug (a defect you are logging). Pass files you touched — a new ticket is only opened for a delta that names at least one changed file, so call it AFTER the write — and, when working in a Brain chat, the chatId so the ticket is tied back to this conversation; pass parentTaskId to file a newly-opened ticket under an open epic (ignored when the delta attaches to an existing ticket). A newly-created ticket opens in review and completes automatically when the change is merged + deployed.',
    parameters: obj({
      projectId: N, summary: S, detail: S,
      kind: { type: 'string', enum: ['improvement', 'fix', 'bug'] },
      files: { type: 'array', items: S }, modality: S, chatId: N, taskId: N,
      parentTaskId: N, createTicket: B,
    }, ['projectId', 'summary']),
    mutates: true,
  },
  'reviews.record': {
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
    mutates: true,
  },
});
