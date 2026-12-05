/**
 * knowledge/analyzerTools.ts — where each analyzer tool of a running review stands, per root, in process.
 *
 * Memory's analyse phase keeps only `done` and `total`, so the per-tool state goes beside it: the review's
 * analyzer run notes it and the host reads it into the run record it posts.
 */

import type { AnalyzerToolsProgress } from '../codeAnalysisTool.js';
import { createRootNotes } from './rootNotes.js';

const notes = createRootNotes<AnalyzerToolsProgress>();

export const noteAnalyzerTools = notes.note;
export const analyzerToolsOf = notes.peek;
export const forgetAnalyzerTools = (rootId: string): void => notes.note(rootId, undefined);
