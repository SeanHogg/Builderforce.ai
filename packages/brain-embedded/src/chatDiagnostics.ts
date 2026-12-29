/**
 * chatDiagnostics — a pure serializer for the "Copy diagnostics" action.
 *
 * The plain transcript (turns + tool I/O) answers "what did the model say?"; this
 * answers "what STATE was this chat in?" — the identity + wiring facts you otherwise
 * have to guess at from screenshots: the chat's own project, the tenant, the project
 * Evermind head (version / mode / learned / queued / last-learned), the learn-gate
 * outcome for the last turn, the agents invited into the chat, and the linked tickets.
 *
 * It is the fix for a whole class of "even after N fixes I can't tell what's wrong"
 * loops: the #1 real cause of "Learning · Connected yet nothing learns" is that the
 * CHAT is bound to a different project (or none) than the panel shows — a fact invisible
 * in the UI but dumped plainly here, with a Signals section that names the likely cause.
 *
 * Pure + host-agnostic (no fetch, no DOM): every surface gathers the data its own way
 * and calls this ONE renderer, so the copied report is identical on web and in VS Code.
 *
 * This module owns the report's top-level layout. Its parts live beside it and are re-exported here, so every
 * existing import path keeps working:
 *   - `chatDiagnosticsTypes`   the data shapes
 *   - `chatDiagnosticsAccount` model funding, allowance thresholds, meter and spend lines
 *   - `chatDiagnosticsRuns`    the execution-history section
 *   - `chatDiagnosticsSignals` the Signals section
 */

import type { DiagnosticsSection } from '@builderforce/diagnostics-report';
import { workspaceParkLine } from './workspaceParkDiagnostics';
import { DEFAULT_TOOL_LIMIT } from '@builderforce/agent-run';
import { formatAdvertised } from './toolExposure';
import type { ChatDiagnosticsData } from './chatDiagnosticsTypes';
import { fmtMeter, formatChatSpend } from './chatDiagnosticsAccount';
import { runHistoryLines } from './chatDiagnosticsRuns';
import { diagnosticsSignals, fmtProject } from './chatDiagnosticsSignals';

export type {
  ChatDiagnosticsRun,
  ChatDiagnosticsRuns,
  ChatDiagnosticsEvermind,
  ChatDiagnosticsMeter,
  ChatDiagnosticsAccount,
  ChatDiagnosticsHistory,
  ChatDiagnosticsData,
} from './chatDiagnosticsTypes';
export { classifyModelFunding, allowanceState, formatChatSpend } from './chatDiagnosticsAccount';
export type { AllowanceState } from './chatDiagnosticsAccount';

/** Linked tickets itemised in the copied report; the count line and Signals cover the rest. */
const MAX_LISTED_LINKED_TICKETS = 10;

/**
 * The "Chat diagnostics" block as a report SECTION — the form `diagnosticsReport` renders.
 * A raw section (no `title`): {@link formatChatDiagnostics} writes its own `## Chat
 * diagnostics` heading, so the text is identical to the lines it has always produced.
 */
export function chatDiagnosticsSection(d: ChatDiagnosticsData): DiagnosticsSection {
  return { id: 'chat-diagnostics', lines: formatChatDiagnostics(d) };
}

/**
 * Render the diagnostics block as Markdown lines (no trailing blank line). Every field
 * is best-effort: an absent value is shown as "unknown"/"none" rather than omitted, so
 * the reader can tell "not gathered" from "genuinely empty".
 */
export function formatChatDiagnostics(d: ChatDiagnosticsData): string[] {
  const lines: string[] = ['## Chat diagnostics'];
  // Named as the CONVERSATION's runtime, not just "surface". The report now also states
  // where each dispatched RUN executed (the Execution history's `ran on:` line), and the
  // two are different machines answering different questions: this one is where the chat
  // turn itself ran, which is the browser on the web and the extension host in the VSIX.
  if (d.surface) lines.push(`- Surface: ${d.surface} (where this CONVERSATION runs; where each dispatched RUN ran is under Execution history)`);
  // FIRST, deliberately: every other number below is only meaningful once you know
  // which build produced them.
  if (d.versions && (d.versions.ui || d.versions.api || d.versions.uiBuildId)) {
    // The build id rides the UI version, never a separate line: they answer one
    // question ("which client produced this?") and split lines get quoted apart.
    const buildId = d.versions.uiBuildId;
    // Named CLIENT, not "UI". The version and hash are the EXTENSION HOST's — the half
    // that runs the tools — and calling it "UI" invited the reading that it described
    // the panel instead, which is exactly how a report of a tool failure could not be
    // matched against the build that fixed it.
    const client = `${d.versions.ui ?? 'unknown'}${buildId ? `+${buildId}` : ''}`
      + (d.versions.uiBuiltAt && d.versions.uiBuiltAt !== 'dev' ? ` (built ${d.versions.uiBuiltAt})` : '');
    lines.push(`- Versions: client ${client} · API ${d.versions.api ?? 'unknown'}`);
    if (buildId === 'dev') {
      lines.push(
        '  - ⚠️ Client build id is "dev" — this capture did NOT come from a packaged build, so its behaviour may not match any released artifact.',
      );
    } else if (d.versions.ui && !buildId) {
      lines.push(
        '  - ⚠️ No client build id — this client does not stamp one, so a rebuild carrying the SAME version is indistinguishable from the build it replaced. "Is the fix in?" cannot be answered from this report.',
      );
    }
    // The two halves, stated separately. A surface that bundles its panel with its host
    // ships them at one age — but only SAYING so makes "the reported version describes
    // the half that was not running the code" a claim a reader can check.
    const webviewId = d.versions.webviewBuildId;
    if (webviewId) {
      const built = d.versions.webviewBuiltAt && d.versions.webviewBuiltAt !== 'dev'
        ? ` (built ${d.versions.webviewBuiltAt})`
        : '';
      lines.push(`  - Webview bundle: ${webviewId}${built}`);
      if (buildId && buildId !== 'dev' && webviewId !== buildId) {
        lines.push(
          '  - ⚠️ The extension host and the webview were built from DIFFERENT source — this install is not one artifact, so a fix present in one half may be absent from the other. Reinstall the packaged extension before trusting either version above.',
        );
      }
    }
    if (d.versions.posixShell) lines.push(`  - ${d.versions.posixShell}`);
  }
  lines.push(`- Chat: ${d.chatTitle?.trim() ? `"${d.chatTitle.trim()}"` : 'Untitled'}${d.chatId != null ? ` (#${d.chatId})` : ''}${d.chatVisibility ? ` · ${d.chatVisibility}` : ''}`);
  // Directly under the chat line, because it qualifies everything below it: the same
  // trace reads as a healthy answer in `chat` and as an unfinished execution in `work`.
  if (d.mode) lines.push(`- Mode: ${d.mode}`);
  // The ship policy decides what the ship contract below means: under `leave_uncommitted`
  // (a setting, a sub-agent, or a publish hold) commits/pushes are REFUSED on purpose, so
  // the run ending uncommitted is correct.
  if (d.shipPolicy) {
    const sp = d.shipPolicy;
    lines.push(`- Ship policy: ${sp.mode} (source: ${sp.source})${sp.mode === 'leave_uncommitted' ? ' — commit/push/PR calls are refused by policy, so uncommitted changes are expected' : ''}`);
    if (sp.hold) {
      lines.push(`  - Publish hold: ON (set by user message #${sp.hold.messageNumber}: "${sp.hold.text.slice(0, 120)}") — lifted only when the user explicitly asks to ship`);
    }
  }
  // A pending question is the one state that makes a FINISHED run still need the human:
  // the run settled terminally on an `ask_user`, so the chat is blocked on a decision.
  // Printed right after the hold because both invert the "the run ended, so it's done"
  // reading. Absent means not gathered; an empty list means genuinely none pending.
  if (d.pendingQuestions != null) {
    if (d.pendingQuestions.length === 0) {
      lines.push('- Questions pending: none');
    } else {
      lines.push(`- Questions pending (${d.pendingQuestions.length}):`);
      for (const q of d.pendingQuestions) {
        lines.push(`  - ${q.text.slice(0, 240)}`);
      }
    }
  }
  // Directly under the chat too: this report is a trimmed view, and the count plus the
  // location is how a reader gets from it to the whole conversation.
  if (d.history) {
    lines.push(
      `- History (loaded): ${d.history.messages} message(s) · ${d.history.steps} run step(s)`
        + ` · full dialogue: ${d.history.location ?? 'not reported by this surface'}`,
    );
    if (d.history.steps === 0 && d.history.traceSteps) {
      lines.push(`- Run trace: ${d.history.traceSteps} event(s) available outside the loaded history rows.`);
    }
  }
  lines.push(`- Chat's project: ${fmtProject(d.projectId, d.projectName)}`);
  // ALWAYS printed, even when it matches (or is absent). Printing it only on a mismatch
  // is what made "nothing selected" and "selected but unadopted" indistinguishable.
  lines.push(
    `- Panel's selected project: ${fmtProject(d.selectedProjectId, d.selectedProjectName)}`
      + (d.selectedProjectId != null && d.selectedProjectId === d.projectId ? " (same as the chat's)" : ''),
  );
  lines.push(`- Tenant: ${d.tenantId != null ? `#${d.tenantId}` : 'unknown'} · User: ${d.userId ?? 'unknown'}`);
  // Printed only when gathered: an absent line means "not gathered", never "no workspace
  // selection". A MISMATCH with the line above is the exact cause of a 403 "Project
  // belongs to a different workspace" on every platform write — a parked re-scope handed
  // back another tenant's token while the workspace selection still points elsewhere.
  if (d.workspacePark) {
    lines.push(workspaceParkLine(d.workspacePark));
  } else if (d.workspaceTenantId != null) {
    const same = `${d.workspaceTenantId}` === `${d.tenantId}`;
    lines.push(`- Workspace tenant (selected): #${d.workspaceTenantId}${same ? ' (same as the token tenant)' : ' — MISMATCH: platform writes will 403 against this workspace'}`);
  }
  // Printed only when known: an absent line means "not gathered", never "no role".
  // Every mutating built-in tool is gated at ≥ developer, so a `contributor` here is
  // the likely cause of a run whose failed steps are all HTTP 403 role refusals.
  if (d.role != null && d.role.trim() !== '') {
    lines.push(`- Workspace role: ${d.role}`);
  }

  // Account: plan, billing, quota and model entitlement. Rendered BEFORE the Evermind
  // block because it explains a whole class of "the model is dumb / it stopped
  // answering" reports that have nothing to do with wiring — a free, card-less tenant
  // out of tokens looks exactly like a broken install until these numbers are stated.
  const acct = d.account;
  if (acct) {
    lines.push(
      `- Plan: ${acct.plan ?? 'unknown'}`
        + ` · billing ${acct.billingStatus ?? 'none'}${acct.billingStatus === 'none' || acct.billingStatus == null ? ' (no payment method on file)' : ''}`
        + `${acct.canUsePremiumModels != null ? ` · premium models ${acct.canUsePremiumModels ? 'entitled' : 'NOT entitled'}` : ''}`,
    );
    lines.push(
      `- Model: ${acct.model ?? 'auto (gateway routes per turn)'}`
        + `${acct.modelFunding ? ` · funded by ${acct.modelFunding}` : ''}`
        + `${acct.planModelCount != null ? ` · ${acct.planModelCount} models in plan pool` : ''}`
        + ` · BYO accounts: ${acct.byoProviders?.length ? acct.byoProviders.join(', ') : 'none'}`,
    );
    if (acct.failoverPolicy) lines.push(`- Model failover: ${acct.failoverPolicy}`);
    const meters = acct.meters ?? [];
    if (meters.length) {
      lines.push(`- Usage this period${acct.periodStart ? ` (since ${acct.periodStart}` : ''}${acct.resetsAt ? `${acct.periodStart ? ', ' : ' ('}resets ${acct.resetsAt})` : acct.periodStart ? ')' : ''}:`);
      for (const m of meters) lines.push(`  - ${fmtMeter(m)}`);
    } else {
      lines.push('- Usage this period: not available (consumption snapshot unavailable)');
    }
    if (acct.extensionVersion || acct.baseUrl) {
      lines.push(`- Client: ${acct.extensionVersion ? `v${acct.extensionVersion}` : 'unknown version'}${acct.baseUrl ? ` → ${acct.baseUrl}` : ''}`);
    }
  } else {
    lines.push('- Plan / usage: not gathered (account snapshot unavailable — signed out, or the consumption endpoint failed)');
  }

  const spendLine = formatChatSpend(d.spend);
  lines.push(spendLine ?? "- This chat's cost: not on this chat row (no spend rollup — dollars are not the plan meters above)");

  // Tool availability — the difference between "the model chose not to act" and
  // "the model COULD not act". A zero here explains any number of turns that end
  // in "I don't have that data".
  const tools = d.tools;
  if (tools) {
    // REGISTERED vs ADVERTISED are different numbers and conflating them misreads
    // the fix: the whole catalog stays registered, but only a relevance-selected
    // subset is sent per turn (~300 definitions is past the point where most
    // providers reliably emit any tool call).
    //
    // This used to report the CEILING (`up to 64 advertised`) computed from the
    // registry size alone, while the Diagnostics block directly below reported the
    // MEASURED range off the same run's trace — one report, two answers to one
    // question, and the ceiling was the answer that could never be wrong-looking
    // enough to investigate. It now states what was actually sent, and says so
    // plainly when nothing has been measured yet rather than inventing a bound.
    lines.push(
      `- Tools available to the model: ${tools.count} registered`
        + formatAdvertised(tools, DEFAULT_TOOL_LIMIT)
        + `${tools.loading ? ' (catalog still loading)' : ''}`
        + `${tools.error ? ` · catalog error: ${tools.error}` : ''}`,
    );
  } else {
    // NEVER omit this line. A silently absent tool count is indistinguishable from a
    // healthy one, and that is precisely how a surface that forgot to gather it went
    // unnoticed: the VSIX report read clean while the model had no tools to call.
    lines.push('- Tools available to the model: not gathered (this surface did not report its tool registry — a zero here is invisible, so treat any "announced a tool call and stopped" turn as unexplained)');
  }

  const ev = d.evermind;
  if (ev) {
    lines.push(
      `- Project model (chat's project): v${ev.version} · ${ev.mode}`
        + `${ev.inferenceEnabled != null ? ` · inference ${ev.inferenceEnabled ? 'on' : 'off'}` : ''}`
        + ` · teacher ${ev.teacherModel ? ev.teacherModel : 'none'}`
        + `${ev.contributions != null ? ` · Learned ${ev.contributions}` : ''}`
        + `${ev.pending != null ? ` · Queued ${ev.pending}` : ''}`
        + ` · Last learned ${ev.lastLearnedAt ? ev.lastLearnedAt : 'never'}`,
    );
  } else {
    lines.push(`- Project model (chat's project): not resolved (no project, or head unavailable)`);
  }

  if (d.lastLearn) {
    lines.push(
      `- Last turn learn gate: learned=${d.lastLearn.learned}`
        + ` · reported v${d.lastLearn.version}`
        + `${d.lastLearn.reason ? ` · reason=${d.lastLearn.reason}` : ''}`,
    );
  } else {
    lines.push('- Last turn learn gate: unknown (no assistant turn carried a learn outcome)');
  }

  // NAME first, ref in brackets. The ref still has to be here — it is what
  // `chats.dispatch_agent` takes and what an execution row records — but a report whose
  // roster line is three uuids cannot tell its reader who is on the work, which was the
  // whole reason to print the line.
  const agents = d.agents ?? [];
  lines.push(
    `- Agents in chat (${agents.length})`
      + (agents.length
        ? ': ' + agents.map((a) => {
            const name = a.name?.trim();
            const kind = a.builtinKind ? `, built-in ${a.builtinKind}` : '';
            return name && name !== a.agentRef
              ? `${name} [${a.agentRef}] (${a.role}${kind})`
              : `${a.agentRef} (${a.role}${kind})`;
          }).join(', ')
        : ''),
  );

  const tickets = d.tickets ?? [];
  if (tickets.length) {
    lines.push(`- Linked tickets (${tickets.length}):`);
    for (const tk of tickets.slice(0, MAX_LISTED_LINKED_TICKETS)) {
      lines.push(`  - ${tk.kind} #${tk.ref}${tk.label ? ` "${tk.label}"` : ''}${tk.linkType || tk.status ? ` [${[tk.linkType, tk.status].filter(Boolean).join(', ')}]` : ''}`);
    }
    if (tickets.length > MAX_LISTED_LINKED_TICKETS) {
      lines.push(`  - …and ${tickets.length - MAX_LISTED_LINKED_TICKETS} more linked ticket(s)`);
    }
  } else {
    lines.push(d.ticketSnapshotAvailable === false
      ? '- Linked tickets: snapshot unavailable.'
      : '- Linked tickets (0 in this snapshot)');
  }
  for (const receipt of d.ticketLinksOutsideSnapshot ?? []) {
    lines.push(`- Run trace: link recorded for ticket #${receipt.ticketId} on chat #${receipt.chatId}. The ticket is absent from the linked-ticket snapshot.`);
  }

  lines.push(...runHistoryLines(d.runs, d.sessionWork ?? 0));
  if ((d.sessionWork ?? 0) > 0) {
    lines.push(d.sessionShipped
      ? '- Delivery evidence: the trace confirms a push to the base branch.'
      : '- Delivery evidence: local work recorded. A push to the base branch is unverified.');
  }

  const signals = diagnosticsSignals(d);
  if (signals.length) {
    lines.push('', '### Signals');
    for (const s of signals) lines.push(`- ${s}`);
  }
  return lines;
}
