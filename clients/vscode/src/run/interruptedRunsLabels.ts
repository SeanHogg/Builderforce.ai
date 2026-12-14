/**
 * Localized copy for the run list's "Interrupted" rows (`InterruptedRuns.tsx`) and the
 * continuation turn Resume sends through the composer. Translated through `vscode.l10n`
 * like every panel string and merged into the panel's label bundle under `ir.*`; the
 * webview reads it with `makeT`, keeping the English default for any key it lacks.
 * `{when}`, `{count}`, `{died}`, `{ticket}`, `{owner}` and `{state}` are TEMPLATES the renderer fills, so they stay
 * literal here. The `ir.continue*` keys are the headings of the continuation turn (`interruptedResumeTurn.ts`); the
 * `ir.child*` keys word what became of the run's sub-agents in it. The run's ask, plan, files and steps, and a child's
 * handle, label, owner, ticket, brief and report, are data.
 */

import { webviewLabels } from "../shared/webviewLabels";

export const interruptedRunsLabels = webviewLabels({
  "ir.title": "Interrupted runs",
  "ir.interrupted": "Interrupted",
  "ir.at": "Interrupted {when}",
  "ir.openChat": "Open chat",
  "ir.resume": "Resume",
  "ir.dismiss": "Dismiss",
  "ir.failed": "Couldn't resume",
  "ir.busy": "This chat is running",
  "ir.chatPending": "Another run is resuming in this chat",
  "ir.continue": "Continue the task that was interrupted when the editor closed.",
  "ir.continueAsk": "The original request, verbatim:",
  "ir.continuePlan": "The plan when it stopped:",
  "ir.continueFiles": "Files changed so far:",
  "ir.continueFacts": "Facts this run recorded (data from its own memory writes; verify against code before relying on them):",
  "ir.continueRead": "Files this run already read (re-read only if you need a detail not in the facts above):",
  "ir.continueSteps": "The last steps before it stopped:",
  "ir.continueChildren": "Sub-agents:",
  "ir.continueScope": "Continue only this chat's task above. Check what is already done before redoing it, and do not pick up any other session's work.",
  "ir.childrenStarted": "Sub-agents your interrupted run had started: {count}.",
  "ir.childrenDied": "{died} of them died with the editor and are NOT running now.",
  "ir.childTicket": "ticket {ticket}",
  "ir.childStartedBy": "started by {owner}",
  "ir.childInterrupted": "interrupted — not resumed; re-spawn or do it yourself",
  "ir.childBrief": "Its brief was:",
  "ir.childReturned": "{state} — its report was already returned to you by wait_agents.",
  "ir.childReport": "{state} — its report:",
  "ir.childNoReport": "{state}, no report kept.",
  "ir.childState.running": "running",
  "ir.childState.done": "done",
  "ir.childState.failed": "failed",
  "ir.childState.stopped": "stopped",
});
