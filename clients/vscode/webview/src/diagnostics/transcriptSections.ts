/**
 * The FIXED sections of the copied transcript — everything that is not the timeline.
 *
 * Section PROVIDERS: each returns `DiagnosticsSection`s as data and `buildTranscript`
 * renders them with the one `diagnosticsReport` builder (no private joining). Split from
 * `transcript.ts` so the report can measure what it must carry before it decides how much
 * room the timeline gets (`ceiling − fixed`). Pure: takes the already-merged events.
 *
 * Every section is RAW (no `title`): each writes its own heading and trailing blank line,
 * so the rendered text is exactly what the old line arrays joined to.
 */

import type { DiagnosticsSection } from '@builderforce/diagnostics-report';
import {
  chatDiagnosticsSection,
  chatReportAcceptanceSection,
  chatReportJsonSection,
  computeBrainDiagnostics,
  detectUnbackedTicketClaim,
  detectUnbackedWriteClaim,
  UNBACKED_TICKET_CLAIM_NOTICE,
  UNBACKED_WRITE_CLAIM_NOTICE,
  formatBrainDiagnostics,
  formatBrainProvenance,
  midRunNotice,
  formatSubagentDiagnostics,
  isWorkspaceParkedRun,
  truncateMiddle,
} from '@seanhogg/builderforce-brain-embedded';
import type { BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import type { TranscriptInput } from './transcript';

/** The conversation error is free text of unknown size; bound it so it cannot crowd the JSON out. */
const MAX_ERROR_CHARS = 4_000;
/** A chat title is user-authored; bound it in the header. */
const MAX_TITLE_CHARS = 200;

/** Title and chat/project provenance — a pasted transcript says WHICH conversation and project it came from. */
function identitySection(input: TranscriptInput): DiagnosticsSection {
  const lines: string[] = ['# BuilderForce chat transcript'];
  if (input.chatTitle || input.chatId != null) {
    const title = truncateMiddle(input.chatTitle?.trim() ?? '', MAX_TITLE_CHARS) || 'Untitled chat';
    lines.push(`Chat: ${title}${input.chatId != null ? ` (#${input.chatId})` : ''}`);
  }
  lines.push(`Project: ${input.project ? `${input.project.name} (#${input.project.id})` : 'No project'}`);
  return { id: 'identity', lines };
}

/**
 * Model + account provenance — surface, configured vs actual model, which account served the
 * turns, and any connected account the gateway could NOT use (e.g. an expired Claude
 * subscription that silently fell back to the shared pool — the "should have used Opus"
 * context). SHARED formatter, so this copy and the web triage report stay identical.
 */
function provenanceSection(input: TranscriptInput, events: BrainTraceEvent[]): DiagnosticsSection {
  return {
    id: 'provenance',
    lines: [...formatBrainProvenance(events, { configuredModel: input.model, surface: 'VS Code (VSIX)' }), ''],
  };
}

/** Title, chat/project provenance, chat diagnostics, run diagnostics, notices, flags — in report order. */
export function headSections(input: TranscriptInput, events: BrainTraceEvent[]): DiagnosticsSection[] {
  const sections: DiagnosticsSection[] = [identitySection(input)];

  // Chat diagnostics — the identity + Evermind wiring state (project the CHAT is bound
  // to, tenant, head version/mode/learned/queued/last-learned, the last turn's learn-gate
  // outcome, invited agents, linked tickets) plus a Signals section naming the likely
  // cause of "connected yet nothing learns". Shared pure renderer (web parity later).
  if (input.diagnostics) {
    const chat = chatDiagnosticsSection(input.diagnostics);
    sections.push({ ...chat, lines: ['', ...chat.lines] });
  }

  sections.push(provenanceSection(input, events));

  // Diagnostics block — the verdict (tool calls never emitted / context exhaustion vs
  // model degradation) plus the token/tool-payload/downgrade numbers behind it. Same
  // shared builder the web triage report uses, so both copy surfaces agree. The
  // MESSAGES go in too: the "narrated a tool call, made none" verdict is only
  // reachable by reading the turns against the trace.
  // A run refused by a parked workspace has NO trace, yet its verdict is the whole answer: the block is still drawn.
  const workspaceParked = isWorkspaceParkedRun(input.diagnostics, input.error);
  if (events.length || workspaceParked) {
    sections.push({
      id: 'diagnostics',
      lines: [
        ...formatBrainDiagnostics(
          computeBrainDiagnostics(events, input.model, input.messages, { running: input.running, workspaceParked }),
        ),
        '',
      ],
    });
  }

  // CAPTURE STATE. A report copied while the agent is still working describes an
  // unfinished run, and every downward-looking signal in it ("no file was written",
  // "no ticket was linked") is premature rather than damning. Saying so once, up
  // front, is the difference between a useful mid-run capture and a misleading one.
  if (input.running) sections.push({ id: 'mid-run', lines: [midRunNotice(input.activity, Date.now()), ''] });

  const subagentLines = formatSubagentDiagnostics(input.subagents ?? [], Date.now());
  if (subagentLines.length) sections.push({ id: 'subagents', lines: [...subagentLines, ''] });

  // Structural honesty flags — an assistant turn that CLAIMED a file write or a
  // filed/linked ticket while no such tool call succeeded. Web parity: these ran only
  // in the web triage report, so a VSIX capture of the same failure said nothing.
  if (detectUnbackedWriteClaim(events, input.messages)) {
    sections.push({ id: 'unbacked-write-claim', lines: [UNBACKED_WRITE_CLAIM_NOTICE, ''] });
  }
  if (detectUnbackedTicketClaim(events, input.messages)) {
    sections.push({ id: 'unbacked-ticket-claim', lines: [UNBACKED_TICKET_CLAIM_NOTICE, ''] });
  }

  return sections;
}

/** The conversation-error section, after the timeline. None when there is no error. */
export function errorSections(input: TranscriptInput): DiagnosticsSection[] {
  return input.error
    ? [{ id: 'conversation-error', lines: ['### Conversation error', truncateMiddle(input.error, MAX_ERROR_CHARS), ''], attention: true }]
    : [];
}

/** The `pipeline.acceptance` verdicts, then the machine-readable JSON appendix, LAST. None when no report was supplied. */
export function jsonSections(input: TranscriptInput): DiagnosticsSection[] {
  if (!input.report) return [];
  const json = chatReportJsonSection(input.report);
  return [chatReportAcceptanceSection(input.report), { ...json, lines: ['', ...json.lines] }];
}
