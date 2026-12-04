/**
 * What counts as something the MODEL said to the user, out of a persisted transcript.
 *
 * An assistant-role row is not always a reply: a run step (`role:'tool'`), a server
 * activity line, and a consolidation marker (a "Consolidate" summary, or a run's
 * auto-compaction note persisted mid-run) all sit in the same list. Every reader that
 * asks "what did the model answer last" — retry, the newest-reply actions, triage claim
 * detectors, a child's result — uses this one predicate, so none of them mistakes a note
 * for an answer.
 */

import { isConsolidationMarker } from '@seanhogg/builderforce-memory/working';
import { isActivityMessage } from './chatActivity';
import { isComposerCommandMessage } from './composerCommandRows';
import { isStoppedBeforeStart } from './stoppedTurn';
import { isStepMessage } from './types';

export function isModelReply(m: { role: string; metadata?: string | null }): boolean {
  // A run stopped before it started leaves a marker row, written by no model.
  // A command's host reply is written by no model either.
  return m.role === 'assistant' && !isStepMessage(m) && !isConsolidationMarker(m) && !isActivityMessage(m) && !isStoppedBeforeStart(m) && !isComposerCommandMessage(m);
}
