/** Reading a manager chat's persisted tool trace and rolling it up. PURE. */
import { isStepMessage, traceWithPersistedSteps, type BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import type { BrainMessage } from '../builderforceApi';

/**
 * The tool trace of a chat, from its durable step rows: every `role:'tool'` message whose
 * metadata is a `{ kind:'step', … }` step, as trace events in time order. PURE — the same
 * reader the timeline and the triage diagnostics use, so all three agree on what ran.
 */
export function chatStepTrace(messages: BrainMessage[]): BrainTraceEvent[] {
  return traceWithPersistedSteps(messages, []);
}

/** The visible conversation: the user/assistant turns, never the step rows. */
export function conversationTurns(messages: readonly BrainMessage[]): BrainMessage[] {
  return messages.filter((m) => !isStepMessage(m));
}

/** Read the agent display name a reply was attributed with (`metadata.authoredBy`). */
export function authorOf(message: BrainMessage): string | null {
  if (!message.metadata) return null;
  try {
    const parsed = JSON.parse(message.metadata) as { authoredBy?: { name?: string } };
    return parsed.authoredBy?.name ?? null;
  } catch {
    return null;
  }
}

/** Read the model provenance a reply carries (`metadata.provenance`). */
export function provenanceOf(message: BrainMessage): { model?: string; account?: string; vendor?: string } | null {
  if (!message.metadata) return null;
  try {
    const parsed = JSON.parse(message.metadata) as { provenance?: { model?: string; account?: string; vendor?: string } };
    return parsed.provenance ?? null;
  } catch {
    return null;
  }
}

/** What the trace says happened, rolled up. PURE. */
export interface TraceRollup {
  /** Steps of category 'tool' — an actual platform call. */
  toolCalls: number;
  toolErrors: number;
  /** Steps of category 'llm' — one per model turn in the reply loop. */
  modelTurns: number;
  /** Model turns that emitted ZERO tool calls. */
  turnsWithoutTools: number;
  /** Tool ids called, most frequent first. */
  byTool: Array<{ tool: string; count: number; errors: number }>;
  /** How many tools the model was actually offered, per the newest llm step that says. */
  advertisedTools: number | null;
  /**
   * Distinct models that actually ran, in first-seen order.
   *
   * Load-bearing for the stall findings: the reply loop is SUPPOSED to abandon a model
   * that will not emit tool calls and try another. One model across every turn means the
   * failover did not happen — a different (and worse) fact than "two models both refused",
   * and the finding used to assert the second while the trace showed the first.
   */
  models: string[];
  /** Failover steps — the loop deciding to switch models. Zero with `models.length === 1`
   *  is positive evidence the run never left its first model. */
  failovers: number;
}

/** The shape an `llm` step carries in `result`. */
interface LlmTraceResult { toolCalls?: number; advertisedTools?: number; finishReason?: string; toolNames?: string[] }

function readLlmResult(ev: BrainTraceEvent): LlmTraceResult | null {
  const r = ev.result;
  if (r == null) return null;
  try {
    const parsed: unknown = typeof r === 'string' ? JSON.parse(r) : r;
    return parsed && typeof parsed === 'object' ? (parsed as LlmTraceResult) : null;
  } catch {
    return null;
  }
}

/**
 * A model-failover decision. The agent-reply loop records it as its own `failover`
 * category (a decision, not a model turn); the Brain run loop records it as the
 * `loop.model_failover` message step. Both count, neither as a turn.
 */
function isFailoverStep(ev: BrainTraceEvent): boolean {
  return (ev.category as string) === 'failover' || (ev.category === 'message' && ev.label === 'loop.model_failover');
}

export function summarizeTrace(trace: readonly BrainTraceEvent[]): TraceRollup {
  const byTool = new Map<string, { count: number; errors: number }>();
  const models: string[] = [];
  const out: TraceRollup = {
    toolCalls: 0, toolErrors: 0, modelTurns: 0, turnsWithoutTools: 0,
    byTool: [], advertisedTools: null, models, failovers: 0,
  };
  for (const ev of trace) {
    if (isFailoverStep(ev)) { out.failovers += 1; continue; }
    if (ev.category === 'tool') {
      out.toolCalls += 1;
      const key = ev.label || '(unlabelled)';
      const b = byTool.get(key) ?? { count: 0, errors: 0 };
      b.count += 1;
      if (ev.isError) { b.errors += 1; out.toolErrors += 1; }
      byTool.set(key, b);
      continue;
    }
    if (ev.category !== 'llm') continue;
    out.modelTurns += 1;
    if (ev.label && !models.includes(ev.label)) models.push(ev.label);
    const parsed = readLlmResult(ev);
    if (parsed?.toolCalls === 0) out.turnsWithoutTools += 1;
    if (typeof parsed?.advertisedTools === 'number') out.advertisedTools = parsed.advertisedTools;
  }
  out.byTool = [...byTool.entries()]
    .map(([tool, b]) => ({ tool, count: b.count, errors: b.errors }))
    .sort((a, b) => b.count - a.count);
  return out;
}
