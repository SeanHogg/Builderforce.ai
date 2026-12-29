/**
 * Localized copy for the shared composer's Status tab (plan, usage meters, Evermind)
 * and the spend & savings readouts (the chat's spend pill and its breakdown).
 * Translated through `vscode.l10n` like every panel string and merged into the panel's
 * label bundle; the webview maps these keys onto brain-ui's label shapes in ONE place
 * (`webview/src/chat/composerLabels.ts`). Its own module so the panel does not grow.
 *
 * `{…}` placeholders are substituted by the components, not by l10n. Meter, unit, plan
 * and billing keys are the server's own keys, so a new one only needs a row here.
 */

import { webviewLabels } from "../shared/webviewLabels";

export const workStatusLabels = webviewLabels({
  // Status tab — account
  "app.usageEmpty": "No usage meters for this plan.",
  "ws.limitsLifted": "limits lifted",
  "ws.limitsLiftedHint": "You are a superadmin operator, so every limit is lifted for you — the plan’s own limits still apply to its members.",
  "ws.plan.free": "Free",
  "ws.plan.pro": "Pro",
  "ws.plan.teams": "Teams",
  "ws.plan.enterprise": "Enterprise",
  "ws.billing.past_due": "Past due",
  "ws.billing.canceled": "Canceled",
  "ws.billing.trialing": "Trial",
  "ws.billing.incomplete": "Incomplete",
  // Status tab — usage meters, by the server's meter key
  "ws.meter.ai_credits": "AI credits",
  "ws.meter.cloud_runs": "Cloud runs",
  "ws.meter.container_minutes": "Container minutes",
  "ws.meter.ingestion": "Ingestion",
  "ws.meter.error_events": "Error events",
  "ws.meter.outbound_fetches": "Outbound fetches",
  "ws.meter.feedback_submissions": "Feedback",
  "ws.meter.replay_recordings": "Recordings",
  // …and their units
  "ws.unit.credits": "credits",
  "ws.unit.bytes": "bytes",
  "ws.unit.runs": "runs",
  "ws.unit.events": "events",
  "ws.unit.fetches": "fetches",
  "ws.unit.submissions": "submissions",
  "ws.unit.minutes": "minutes",
  "ws.unit.recordings": "recordings",
  // Status tab — the project's Evermind, as its two facts
  "ws.evermindLearning": "Learning",
  "ws.evermindFrozen": "Not learning",
  "ws.evermindAnswersOn": "Answers on",
  "ws.evermindAnswersOff": "Answers off",
  "ws.evermindHint": "Learning: this project’s chats teach its model. Answers: whether the project model may answer for a paid model. Change both in the BuilderForce Models view.",
  // Spend & savings — the chat's pill and the breakdown behind it
  "spend.spent": "{amount} spent",
  "spend.saved": "{amount} saved",
  "spend.savedApprox": "≈{amount} saved",
  "spend.tokens": "{tokens} tok",
  "spend.pillTitle": "What this conversation cost, and what memory saved",
  "spend.spendHeading": "Spent",
  "spend.platform": "Builderforce plan",
  "spend.yourKey": "Your key",
  "spend.yourKeyHint": "At the provider’s list price",
  "spend.unpriced": "{tokens} tokens on unpriced models",
  "spend.savedHeading": "Saved by memory",
  "spend.savedShare": "{pct}% of the bill",
  "spend.estimated": "estimate",
  "spend.measured": "recorded",
  "spend.nothingSaved": "Nothing saved yet",
  "spend.periodHeading": "AI spend · last {days} days",
  "spend.source.prompt_cache": "Prompt cache",
  "spend.source.memory_answer": "Answered from memory",
  "spend.source.evermind_answer": "Answered by the project model",
  "spend.source.response_cache": "Repeated request",
  "spend.source.context_trim": "Context kept lean",
  "spend.source.recall_overhead": "Recall added",
  "spend.source.local_model": "On this machine",
  "spend.source.deterministic": "Answered by a workspace tool",
  "spend.sourceHint.prompt_cache": "The provider served part of the prompt from its cache at a tenth of the price",
  "spend.sourceHint.memory_answer": "A question asked before was answered from memory — no model call",
  "spend.sourceHint.evermind_answer": "The project’s model answered — no paid model call",
  "spend.sourceHint.response_cache": "An identical request was answered from the gateway cache — no model call",
  "spend.sourceHint.context_trim": "Compaction kept earlier turns out of each call",
  "spend.sourceHint.recall_overhead": "What recalled memories added to each prompt — the cost of recall",
  "spend.sourceHint.local_model": "A model on this machine served the call — what your paid route would have charged for the same tokens",
  "spend.sourceHint.deterministic": "A deterministic workspace action answered — no model call (estimated at a median turn)",
}, {
  "ws.meterOf": "{used} / {limit} {unit}",
  "ws.evermind": "BuilderForce Models",
  "ws.evermindVersion": "v{version}",
  "spend.events": "{count}×",
});
