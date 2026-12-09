/** The transcript and tool-trace section bodies of the manager chat report. PURE. */
import type { BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import { capText, line, windowRows } from '@builderforce/diagnostics-report';
import type { BrainMessage } from '../builderforceApi';
import { authorOf, provenanceOf, type TraceRollup } from './trace';

/** Message window: a long accountability thread is head + tail, never silently cut. */
export const MESSAGE_WINDOW_HEAD = 6;
export const MESSAGE_WINDOW_TAIL = 24;
/** Trace window. One reply can produce a dozen steps; a thread can produce hundreds. */
export const TRACE_WINDOW_HEAD = 10;
export const TRACE_WINDOW_TAIL = 40;

export function formatTranscript(messages: readonly BrainMessage[]): string[] {
  if (messages.length === 0) return ['(no messages — nothing has been asked yet)'];
  const rendered = messages.map((m, i) => {
    const who = m.role === 'user' ? 'You' : authorOf(m) ?? 'assistant';
    const prov = provenanceOf(m);
    const head = `${String(i + 1).padStart(3, ' ')}. [${m.role}] ${who}  seq=${m.seq}  at=${m.createdAt}`
      + (prov?.model ? `  model=${prov.model}${prov.account ? ` account=${prov.account}` : ''}` : '');
    // The message body is capped generously: a manager's answer IS the evidence here, and
    // trimming it to a headline would defeat the report.
    return `${head}\n     ${capText(m.content.replace(/\n/g, '\n     '), 2000)}`;
  });
  return windowRows(rendered, {
    head: MESSAGE_WINDOW_HEAD,
    tail: MESSAGE_WINDOW_TAIL,
    note: (elided) => [
      `     … ${elided} message${elided === 1 ? '' : 's'} elided from the MIDDLE of the thread. The opening`,
      '       questions and the most recent exchange are both kept — a conversation is diagnosed',
      '       from how it started and how it is going now, not from its middle.',
    ],
  });
}

/** A step's args/result as report text — strings verbatim, anything else as JSON. */
function stepText(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

export function formatTrace(trace: readonly BrainTraceEvent[], roll: TraceRollup): string[] {
  const out: string[] = [];
  out.push(line('tool calls', roll.toolCalls));
  out.push(line('tool calls that FAILED', roll.toolErrors));
  out.push(line('model turns', roll.modelTurns));
  out.push(line('model turns that emitted NO tool call', roll.turnsWithoutTools));
  out.push(line('tools advertised to the model', roll.advertisedTools));
  // The two lines that say whether the loop's own remedy ran. A stalled chat on ONE model
  // with ZERO failovers is a different report than the same chat after two failovers.
  out.push(line('models that ran', roll.models.length > 0 ? roll.models.join(', ') : null));
  out.push(line('model failovers (a model would not tool-call, so the loop switched)', roll.failovers));
  out.push('');
  out.push('by tool:');
  if (roll.byTool.length === 0) {
    out.push('  (none — the manager called nothing)');
  }
  for (const t of roll.byTool) {
    out.push(`  ${t.tool}: ${t.count}${t.errors > 0 ? `  FAILED=${t.errors}` : ''}`);
  }
  out.push('');
  if (trace.length === 0) return [...out, '(no trace steps)'];

  const rendered = trace.map((ev, i) => {
    const head = `${String(i + 1).padStart(3, ' ')}. [${ev.category}] ${ev.label || '—'}`
      + `${ev.isError ? '  ERROR' : ''}`
      + `${ev.durationMs != null ? `  ${ev.durationMs}ms` : ''}  at=${ev.ts || '—'}`;
    const parts = [head];
    if (ev.args != null) parts.push(`     args:   ${capText(stepText(ev.args), 600)}`);
    if (ev.result != null) parts.push(`     result: ${capText(stepText(ev.result), 900)}`);
    return parts.join('\n');
  });
  out.push(...windowRows(rendered, {
    head: TRACE_WINDOW_HEAD,
    tail: TRACE_WINDOW_TAIL,
    note: (elided) => [
      `     … ${elided} trace step${elided === 1 ? '' : 's'} elided from the MIDDLE. The rollup above counts`,
      "       every step; the chat's step rows (role 'tool' messages) hold the untrimmed list.",
    ],
  }));
  return out;
}
