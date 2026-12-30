/**
 * What the model reads besides the transcript: the system prompt (persona, then task)
 * and the volatile turn-context tail, rebuilt for every request and never part of the
 * cached prefix.
 *
 * The tail follows the ONE volatile-tail convention (`@seanhogg/builderforce-memory/
 * handoff` `volatileTail`): a single `user` row opened by the `<run-state>` tag,
 * appended AFTER the history, built per request and NEVER persisted into the
 * transcript. Both readers of that convention depend on it — the gateway's prompt
 * caching puts the history breakpoint before the tagged block (an untagged or
 * mid-transcript block that changes every turn re-bills the whole prefix), and the
 * packer never mistakes a tagged block for the user's latest directive.
 */

import { renderPolicyDirectives, type ToolSchema } from "@builderforce/agent-tools";
import { volatileTail } from "@seanhogg/builderforce-memory/handoff";
import { RECALL_TOKEN_BUDGET } from "./policy/context/recallSource.js";
import { estimateTokensFromChars } from "@builderforce/workload";
import { defaultEstimateTokens, messageTokens } from "./policy/compaction/pack.js";

import type { ContextPack, RunMessage, RunPolicy, RunState, RunTask } from "./contract.js";
import type { PolicyHooks } from "./policy/index.js";
import { policyContext, type RunAgentInput } from "./runContext.js";

/** The pack a run carries when its source has nothing (or cannot build). */
export const EMPTY_PACK: ContextPack = { focus: [], facts: [], recall: [] };

const RECALL_HEADING = "## recall";

/** Only the recall portion is optional. Preserve source labels, ranking and whole facts.
 * Apply after openingAnswer has checked ALL candidates for conflicting decisions. */
export function fitPackRecall(pack: ContextPack, remaining = RECALL_TOKEN_BUDGET): ContextPack {
  if (!pack.recall.length) return pack;
  const budget = Number.isFinite(remaining) ? Math.min(remaining, RECALL_TOKEN_BUDGET) : 0;
  const recall: string[] = [];
  let chars = RECALL_HEADING.length;
  for (const line of pack.recall) {
    const next = chars + 1 + line.length;
    if (estimateTokensFromChars(next) > budget || !line.trim()) continue;
    recall.push(line);
    chars = next;
  }
  return recall.length === pack.recall.length ? pack : { ...pack, recall };
}

/**
 * Build the context pack ONCE, before turn 1, with no model call (§6.10): the adapter's
 * `ContextSource`, then the context policy's recall lines appended. The recall hook is
 * handed a context source that answers the pack already built, so the source is asked
 * exactly once per run. A source that throws yields the empty pack — the task still has
 * its prompt, and a missing context is the model's to notice, not a failed run.
 */
export async function buildContextPack(input: RunAgentInput, hooks: PolicyHooks, state: RunState, offered: ToolSchema[]): Promise<ContextPack> {
  let pack: ContextPack;
  try {
    pack = await input.ports.context.pack(input.task);
  } catch {
    pack = EMPTY_PACK;
  }
  if (hooks.context.prefetch && input.ports.context.prefetch && !state.work?.length && !state.specValidation) {
    pack = await hooks.context.prefetch(input.task, pack, input.ports.context, input.signal);
  }
  const built = pack;
  // The source's knowledge port rides along: the recall hook reads BFKP knowledge through it (`policy/context/recallSource.ts`).
  const knowledge = input.ports.context.recall;
  const once: RunAgentInput = { ...input, ports: { ...input.ports, context: { pack: () => built, ...(knowledge ? { recall: knowledge } : {}) } } };
  let recalled: readonly string[] | void = undefined;
  try {
    recalled = await hooks.context.recall(policyContext(once, state, { messages: [], tools: offered }, state.step, 0));
  } catch {
    recalled = undefined; // recall is best-effort; it never fails a run
  }
  return recalled && recalled.length > 0 ? { ...pack, recall: [...pack.recall, ...recalled] } : pack;
}

/**
 * The rows that open a run: a `system` row holding the governance gates the run is bound
 * by and the persona (omitted when there are neither), then the TASK as the first `user`
 * row. Every provider expects at least one user turn, and a task in the system row reads
 * as an instruction to the model rather than as the request it was given. The context
 * pack is NOT here — it is volatile. This is the ONE renderer of the governance
 * directives.
 */
export function openingRows(task: RunTask, gates?: RunPolicy["approvalGates"]): RunMessage[] {
  const system: string[] = [];
  const governance = renderPolicyDirectives(gates);
  const persona = task.persona?.trim() ?? "";
  if (governance && persona !== governance && !persona.startsWith(`${governance}\n\n`)) system.push(governance);
  if (persona) system.push(persona);
  return [
    ...(system.length > 0 ? [{ role: "system" as const, content: system.join("\n\n") }] : []),
    ...(task.transcript?.length ? task.transcript : [{ role: "user" as const, content: task.prompt }]),
  ];
}

/**
 * The turn-context sections, from the pack and the memory brief, or null when there is
 * nothing to say.
 */
export function turnContextBlock(pack: ContextPack, brief: string | null, sections: readonly string[] = []): string | null {
  const lines: string[] = [];
  for (const file of pack.focus) {
    if (file.content !== undefined) {
      lines.push(`## ${file.path}`, file.content);
    } else if (file.outline && file.outline.length > 0) {
      lines.push(`## ${file.path} (outline)`);
      for (const entry of file.outline) lines.push(`- ${entry.heading} (line ${entry.line})`);
    }
  }
  if (pack.chat) {
    lines.push(`## chat`, `${pack.chat.tickets.length} linked tickets, ${pack.chat.runs.length} runs`);
  }
  for (const repo of pack.repos ?? []) {
    lines.push(`## repo ${repo.repo}`, `branch ${repo.branch}`, repo.dirty.length > 0 ? `dirty: ${repo.dirty.join(", ")}` : "clean");
  }
  for (const fact of pack.facts) lines.push(`## ${fact.key}`, fact.content);
  if (pack.recall.length > 0) lines.push(RECALL_HEADING, ...pack.recall);
  if (brief && brief.trim()) lines.push("## brief", brief.trim());
  for (const section of [...sections, ...(pack.prefetch?.tail ?? [])]) if (section.trim()) lines.push(section.trim());
  if (lines.length === 0) return null;
  return lines.join("\n");
}

/**
 * The messages one request carries: the transcript as it stands plus this turn's
 * volatile tail, LAST. The transcript itself is never touched, so the saved state (and
 * the cached prefix) holds no per-turn context and a resumed tick rebuilds the same tail
 * from the persisted pack.
 */
export function withVolatileTail(transcript: readonly RunMessage[], pack: ContextPack, brief: string | null, sections: readonly string[] = []): RunMessage[] {
  const { row } = tailRow(pack, brief, sections);
  return row ? [...transcript, row] : [...transcript];
}

/** The ONE render of the tail: the block and the tagged row it rides as (null when there is nothing to say). No estimate is taken here. */
function tailRow(pack: ContextPack, brief: string | null, sections: readonly string[]): { block: string | null; row: RunMessage | null } {
  const block = turnContextBlock(pack, brief, sections);
  return { block, row: volatileTail([block]) };
}

/**
 * One turn's volatile tail, rendered ONCE: the rows the request carries after its transcript and the two estimates read of it.
 * The kernel renders it in `prepareTurn` (`kernelStep.ts`) and the spend hold, the request and the hand-off figure all reuse it.
 * It is per turn and never persisted: it rides the step's selection, which no checkpoint holds.
 */
export interface RenderedTail {
  /** The tagged tail row, or none when the pack, the brief and the sections say nothing. */
  rows: readonly RunMessage[];
  /** The block's own estimate: what the spend hold adds for the tail (`tailTokens`). */
  blockTokens: number;
  /** The tail row's estimate, framing included: what a model hand-off charges (`turnTail.ts`). */
  rowTokens: number;
}

export function renderTurnTail(pack: ContextPack, brief: string | null, sections: readonly string[] = []): RenderedTail {
  const { block, row } = tailRow(pack, brief, sections);
  return {
    rows: row ? [row] : [],
    blockTokens: block ? defaultEstimateTokens(block) : 0,
    rowTokens: row ? messageTokens(row, defaultEstimateTokens) : 0,
  };
}
