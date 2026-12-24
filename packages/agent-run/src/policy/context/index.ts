/**
 * policy/context — `policy/context/**` — the recall query built from the prompt plus the
 * focus files' terms, never the bare sentence.
 *
 * Owned by WS2e. This module is the context policy the composition in `policy/index.ts`
 * already calls. It supplies the recall LINES the run should carry — the entries the
 * surface's memory capability returns for the prompt plus the focus-file terms. The
 * `ContextPack` itself is built by the adapter's `ContextSource` (§6.10); this hook
 * builds the QUERY, the memory capability runs the search.
 *
 * It is built on the one `recallQuery` owner in `./recall` (PRD 35 E2; brain-embedded imports that same copy) —
 * today's recall searched with the raw user sentence alone, so a run grounding on
 * "the PRD" found the wrong memory — and reads the pack's focus files into the hint,
 * the third part of the editor's `runContextFor` (the pack's recall line is built once
 * per run with no model call, time-boxed and failure-tolerant).
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser
 * and Node.
 */

import type { CapabilityProvider } from "@builderforce/agent-tools";
import type { ContextHook, PolicyContext } from "../hooks.js";
import { emit } from "../../runContext.js";
import { focusHint, recallQuery } from "./recall.js";
import { RECALL_HIT_LIMIT, RecallDeadlineError, recallLines, reportLateRecall, type RecallSource } from "./recallSource.js";

/** The most recalled entries one run carries into its turn-context block. */
export const RECALL_LIMIT = 8;

type MemoryCapability = NonNullable<CapabilityProvider["memory"]>;

/**
 * The memory capability's recall as `key: content` lines. With a knowledge port bound, the memory's
 * own knowledge-index entries (`kind: 'knowledge'`, MEM-02) are left out: knowledge reaches the pack
 * through the port alone, so one hit is never carried twice.
 */
async function memoryLines(memory: MemoryCapability | undefined, ctx: PolicyContext, query: string, knowledgeBound: boolean): Promise<string[]> {
  if (!memory) return [];
  try {
    const recalled = await memory.recall(query, RECALL_LIMIT);
    return (recalled.ok ? recalled.entries ?? [] : [])
      .filter((entry) => !(knowledgeBound && entry.kind === "knowledge"))
      .map((entry) => `${entry.key}: ${entry.content}`);
  } catch (error) {
    await reportRecallFailure(ctx, "memory", error);
    return []; // recall never fails a run
  }
}

/** A recall source that threw: traced as `context.recall_failed`, never swallowed. */
async function reportRecallFailure(ctx: PolicyContext, source: "memory" | "knowledge", error: unknown): Promise<void> {
  await emit(ctx.ports.events, { kind: "context.recall_failed", step: ctx.step, source, reason: error instanceof Error ? error.message : String(error) });
}

/** The knowledge port's hits as budgeted pack lines (`recallSource.ts`). */
async function knowledgeLines(source: RecallSource | undefined, ctx: PolicyContext, query: string): Promise<string[]> {
  if (!source) return [];
  try {
    const hits = await source.recall({
      query,
      limit: RECALL_HIT_LIMIT,
      ...(ctx.task.projectId != null ? { projectId: ctx.task.projectId } : {}),
      ...(ctx.signal ? { signal: ctx.signal } : {}),
    });
    return recallLines(hits);
  } catch (error) {
    // A missed deadline is traced with reason `deadline`; a late failure of the abandoned search
    // (when no host reporter took it) is traced the same way once it lands.
    if (error instanceof RecallDeadlineError) reportLateRecall(error, (late) => void reportRecallFailure(ctx, "knowledge", late));
    await reportRecallFailure(ctx, "knowledge", error);
    return []; // recall never fails a run
  }
}

/** The context hook, as it stands. */
export const contextHook: ContextHook = {
  /**
   * The recall lines the run should carry, for the prompt plus the focus terms: the surface's
   * memory (`CapabilityProvider.memory.recall`) as `key: content` lines, then the tenant's BFKP
   * knowledge through the context source's ONE knowledge port (`ContextSource.recall`, OWN-G010),
   * bounded by its token budget. Nothing when neither is bound or there is no request to ground
   * it on (a hint alone is not a question) — recall is best-effort and never fails a run.
   */
  async recall(ctx: PolicyContext) {
    const memory = ctx.ports.capabilities?.memory;
    const knowledge = ctx.ports.context.recall;
    if ((!memory && !knowledge) || !ctx.task.prompt.trim()) return undefined;
    let hint = "";
    try {
      hint = focusHint(await ctx.ports.context.pack(ctx.task));
    } catch {
      hint = ""; // a pack that cannot build still recalls on the request alone
    }
    const query = recallQuery(ctx.task.prompt, hint);
    const [fromMemory, fromKnowledge] = await Promise.all([memoryLines(memory, ctx, query, !!knowledge), knowledgeLines(knowledge, ctx, query)]);
    const lines = [...fromMemory, ...fromKnowledge];
    return lines.length > 0 ? lines : undefined;
  },
};
