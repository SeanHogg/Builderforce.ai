/**
 * Structural honesty checks over a recorded trace + the visible conversation (split out of `brainTriage.ts`, which re-exports
 * every name here): an unbacked "I saved it" / "I filed it" claim, and a narrated-but-never-made tool call.
 */
import { announcesUntakenAction } from '@builderforce/agent-stall';
import type { BrainMessage } from './types';
import { isModelReply } from './modelReply';
import { isCodeChangeTool } from './localWorkspaceTools';
import { isTicketWriteTool } from './ticketToolVocabulary';
import { isFailedToolResult } from './toolFailure';
import type { BrainTraceEvent } from './brainTraceEvent';

/** Tool labels that PERSIST a file/attachment change. A "saved the file" claim is
 *  only honest if one of these SUCCEEDED this run. Covers the client manifest
 *  (`project_files.save`) and the gateway builtin catalog (`attachments.write`,
 *  advertised `builtin_attachments_write` / `builtin_project_files_save`). The IDE's
 *  own workspace writers (`write_file` / `edit_file`) are {@link isCodeChangeTool}. */
const FILE_WRITE_TOOL = /(attachments|files?|project_files)[._](write|save|update)/i;

/** Did this tool call persist a file — an IDE workspace write or a gateway save? */
function isFileWriteTool(label: string): boolean {
  return isCodeChangeTool(label) || FILE_WRITE_TOOL.test(label);
}

/** THE honesty-flag lines, shared by every copy surface so they cannot drift apart. */
export const UNBACKED_WRITE_CLAIM_NOTICE =
  '⚠ UNBACKED WRITE CLAIM — an assistant turn claimed it saved/updated a file, but no file-write tool (write_file / edit_file / attachments.write / project_files.save) succeeded in this run. The file was NOT modified.';
export const UNBACKED_TICKET_CLAIM_NOTICE =
  '⚠ UNBACKED TICKET CLAIM — an assistant turn claimed it created/filed/linked a ticket or gap, but no create/link tool (tasks.create / chats.link_ticket / tickets.from_delta) succeeded in this run. Nothing was filed or linked to the chat.';

/** Assistant prose that CLAIMS a file/attachment was persisted. */
const FILE_SAVE_CLAIM = /\b(saved|updated|wrote|written|edited|persisted|added)\b[^.!?\n]*\b(file|attachment|roadmap|document|upload|\.md|\.csv|\.txt|\.json)\b/i;

/** Assistant prose that CLAIMS a ticket/gap/task was created, filed, or linked. */
const TICKET_CLAIM = /\b(created|filed|opened|logged|added|linked|tracked)\b[^.!?\n]*\b(ticket|task|gap|epic|issue|objective|bug|card|board)\b/i;

/**
 * Structural honesty check for the "it said it updated the file but didn't" failure:
 * an assistant message that CLAIMS a file/attachment write while NO file-write tool
 * call succeeded in the run. Pure over the recorded trace + visible messages, so the
 * web report and the VS Code transcript flag it identically. The Brain system prompt
 * tells the model not to fake a save; this makes a violation visible in every triage
 * capture (and is reusable by a run-loop guard).
 */
export function detectUnbackedWriteClaim(events: BrainTraceEvent[], messages: BrainMessage[]): boolean {
  return unbackedClaim(events, messages, isFileWriteTool, FILE_SAVE_CLAIM);
}

/**
 * The shape both claim detectors share: a model reply matches `claim` while NO tool event passing
 * `isBackingTool` succeeded this run. Pure over the recorded trace + visible messages.
 */
function unbackedClaim(
  events: BrainTraceEvent[],
  messages: BrainMessage[],
  isBackingTool: (label: string) => boolean,
  claim: RegExp,
): boolean {
  const backed = events.some(
    (e) => e.category === 'tool' && isBackingTool(e.label) && !e.isError && !isFailedToolResult(e.result),
  );
  if (backed) return false;
  return messages.some((m) => isModelReply(m) && typeof m.content === 'string' && claim.test(m.content));
}

/**
 * The ticket twin of {@link detectUnbackedWriteClaim}: an assistant turn that CLAIMS it
 * created/filed/linked a ticket, gap, or task while NO create/link tool call succeeded
 * this run — the "it said it linked the gap to the chat, but the chat shows no link"
 * failure. A REAL create links its own chat in the same call (the host stamps the chat
 * and the server — or the editor's local store — links it), so a claim with no
 * successful create/link tool means nothing was actually filed or linked. Pure over the recorded trace + visible messages, so both copy surfaces flag
 * it identically.
 */
export function detectUnbackedTicketClaim(events: BrainTraceEvent[], messages: BrainMessage[]): boolean {
  return unbackedClaim(events, messages, isTicketWriteTool, TICKET_CLAIM);
}

/**
 * The "it doesn't execute, it just dies" signature: an assistant turn that NARRATES a
 * tool call — announcing it in prose, or writing the bare call as text — while the run
 * recorded ZERO tool steps.
 *
 * This is a model fault, not a user one: the agent loop only runs structured
 * `toolCalls` (plus the inline dialects `xmlToolCalls` lifts), so a model that writes
 * its intent as plain text achieves nothing. Without this detector the triage block
 * scores such a run "healthy" (no errors, no truncation, no context pressure), which
 * is exactly backwards.
 *
 * Deliberately reuses `announcesUntakenAction` — the SAME detector the run loop gates
 * its stall recovery on. Diagnostics that disagreed with the loop about what counts as
 * a stall would be worse than none: a report could call a run healthy while the loop
 * had spent three recovery turns on it.
 *
 * Pure over the merged trace + visible messages, so both copy surfaces flag it
 * identically.
 */
export function detectAnnouncedButUnmadeToolCall(events: BrainTraceEvent[], messages: BrainMessage[]): boolean {
  if (events.some((e) => e.category === 'tool')) return false;
  return messages.some(
    (m) => isModelReply(m) && typeof m.content === 'string' && announcesUntakenAction(m.content),
  );
}
