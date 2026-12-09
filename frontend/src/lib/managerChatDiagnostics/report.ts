/** The "Ask the manager" section provider and the one-builder call with its JSON appendix. */
import {
  REPORT_BUDGET_CHARS,
  diagnosticsReport,
  line,
  type DiagnosticsContext,
  type DiagnosticsSection,
} from '@builderforce/diagnostics-report';
import { managerChatFindings } from './findings';
import { formatTrace, formatTranscript } from './render';
import { summarizeTrace } from './trace';
import type { ManagerChatDiagnosticsInput } from './types';

/**
 * Build the full "Ask the manager" diagnostics report.
 *
 * Order: environment → findings → who answers → transcript → tool trace → raw JSON.
 * The trace sits BELOW the transcript because the transcript is what the reader already
 * saw and will describe; the trace is the evidence that explains it.
 */
export function buildManagerChatDiagnosticsReport(
  input: ManagerChatDiagnosticsInput,
  ctx: DiagnosticsContext,
): string {
  return diagnosticsReport(ctx, managerChatDiagnosticsSections(input), {
    banner: '=== BUILDERFORCE — ASK THE MANAGER (CHAT DIAGNOSTICS) ===',
    environment: [
      ['projectId', input.projectId],
      ['chatId', input.handle?.chatId ?? '(unresolved)'],
    ],
    payload: {
      data: {
        projectId: input.projectId,
        handle: input.handle,
        messages: input.messages,
        trace: input.trace,
      },
      note: `(rows elided: the full report would exceed ${REPORT_BUDGET_CHARS} characters. Every computed block above is intact.)`,
      compact: () => ({
        projectId: input.projectId,
        handle: input.handle,
        messages: `<elided: ${input.messages.length} messages — see the transcript above>`,
        // The trace ROLLUP survives compaction even when the rows do not: it is the block a
        // reader most needs when everything else has been trimmed.
        trace: input.trace == null ? null : summarizeTrace(input.trace),
      }),
    },
  });
}

/** The "Ask the manager" report as SECTIONS: findings → who answers → transcript → tool trace. */
export function managerChatDiagnosticsSections(input: ManagerChatDiagnosticsInput): DiagnosticsSection[] {
  const sections: DiagnosticsSection[] = [];
  let out: string[] = [];
  const open = (id: string): void => {
    out = [];
    sections.push({ id, lines: out });
  };

  open('findings');
  const findings = managerChatFindings(input);
  out.push(`-- Findings (${findings.length}) --`);
  out.push('Derived from the transcript AND the tool trace, most actionable first. A reply that');
  out.push('says it lacks data means four different things depending on what the trace shows;');
  out.push('these separate them.');
  if (findings.length === 0) {
    out.push('(nothing detected — the manager called its tools and answered from them)');
  }
  for (const f of findings) out.push(`[${f.severity}] ${f.code}: ${f.text}`);
  out.push('');

  open('who-answers');
  out.push('-- Who answers --');
  out.push(line('agentRef', input.handle?.agentRef ?? null));
  out.push(line('agentName', input.handle?.agentName ?? null));
  out.push(line('designated manager (vs the built-in Manager agent)', input.handle?.designated ?? null));
  out.push('');

  open('transcript');
  out.push(`-- Transcript (${input.messages.length} message${input.messages.length === 1 ? '' : 's'}) --`);
  if (input.messagesError) out.push(`(partial: ${input.messagesError})`);
  out.push(...formatTranscript(input.messages));
  out.push('');

  open('trace');
  out.push('-- Tool trace (what the manager actually did) --');
  out.push('One step per platform tool call and one per model turn. A model turn recording');
  out.push('toolCalls=0 is the ONLY positive evidence that the manager narrated instead of');
  out.push('acting — the transcript cannot show it.');
  if (input.trace == null) {
    out.push(`(unavailable${input.traceError ? `: ${input.traceError}` : ''} — this is NOT the same as "it called nothing")`);
  } else {
    out.push(...formatTrace(input.trace, summarizeTrace(input.trace)));
  }
  out.push('');

  return sections;
}
