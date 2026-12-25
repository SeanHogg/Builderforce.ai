/**
 * policy/compaction — `policy/compaction/**` — the transcript fold, the reserve tokens
 * and the window fit.
 *
 * Owned by WS2a. This module replaces the no-op stub with a real port of the
 * compaction behaviour the platform already runs today:
 *
 *   • `pack.ts` BINDS the pure `packHandoff` transcript packer
 *     (`@seanhogg/builderforce-memory/handoff`, PRD 34 §3.3) — the leading system
 *     messages stay first, the latest user directive stays verbatim, tool-call pairing
 *     is never broken, the verbatim tail takes what the budget allows, and the dropped
 *     middle becomes ONE note (summary → recall → elision marker) whose role keeps
 *     turns alternating. Imported, never copied (PRD 35 §3.1).
 *
 *   • `compact.ts` ports the cloud loop's `compactMessages`
 *     (`api/src/application/llm/compactMessages.ts`): gate on window pressure with
 *     reserve tokens, charge the advertised tool schemas against the budget, mask stale
 *     observations (C2), pin the task brief when a nudge is the latest directive,
 *     compress the middle into ONE memory note, and fall back to truncating bulky tool
 *     results in place only when packing alone cannot fit. Never drops the system
 *     prompt or the current task. C9 reads `RunPolicy.levers` and the model's tier
 *     boundary (`@builderforce/model-catalog`); specialist capture is the surface's. The summarizer IS: the dropped middle is summarised through the
 *     run's own `ModelTransport` with the source's summary request
 *     (`compactionSummaryRequest`), and the recall note comes from the run's `memory`
 *     capability — both PORTS, so a surface supplies no compaction wiring at all.
 *
 *   • `reserve.ts` binds the reply reserve (`@builderforce/run-policy`
 *     `DEFAULT_HANDOFF_RESERVE_TOKENS` / `handoffReserveTokens`) and ports on-prem's
 *     reserve floor (`agent-settings.ts`, 20,000) with its ensure/resolve pair.
 *
 *   • `modelHandOff.ts` packs the context for the incoming model's window when a stall fails
 *     the run over onto another model; `rows.ts` maps the transcript row to the packers'
 *     shape and back; `handoff.ts` is the packer's host-neutral binding.
 *
 * The hook below is the ONE export the composition in `policy/index.ts` calls:
 * `compactionHook`. It reads the run's `PolicyContext`, returns the compacted
 * `RunMessage[]` and how many rows it dropped, and reports the reserve tokens it held
 * back. It returns nothing when the transcript already fits, leaving the run alone.
 *
 * `RunPolicy.entryPoint` is a telemetry label only — this module never branches on it.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser
 * and Node.
 */

import { createHistoryCompactionHook, type HistoryCompactionPorts } from "./history.js";
import type { CostLeverId } from "../../contract.js";
import type { CompactionHook, CompactionResult, PolicyContext } from "../hooks.js";
import {
  C9_TIER_LEVER,
  CLOUD_COMPACT_DEFAULTS,
  OBSERVATION_MASK_TURNS,
  compactionSummaryRequest,
  type CompactionSummarizer,
} from "./compact.js";
import { priceTierBoundary } from "@builderforce/model-catalog";
import { turnRouting } from "../model/index.js";
import { samplingFor } from "../model/sampling.js";
import { foldRows } from "./fold.js";
import { handOff } from "./modelHandOff.js";
import { replyReserve, servingModel } from "./reserve.js";
import { turnSizeOf } from "./rows.js";

/** Cost lever C2 — mask stale tool-result observations before packing. */
const C2_MASK_LEVER: CostLeverId = "c2_observation_masking";
/** How many recalled entries the dropped-middle note may draw on. */
const RECALL_LIMIT = 8;


/** The compaction options a hook decides for a run (so adapters can override). */
export interface CompactionHookOptions {
  /** Durable cell history strategy; otherwise compact the runtime transcript. */
  history?: HistoryCompactionPorts;
  /** The token cost cap — the run's token budget or the cloud default. */
  maxTokens?: number;
  /** The serving model's long-context price-tier boundary, when cost lever C9 is on. */
  priceTierBoundary?: number;
  /** The summarizer for the dropped middle; absence falls back to recall / elision. */
  summarize?: CompactionSummarizer;
  /** The memory recall for the latest directive, when there is no summarizer. */
  recall?: (query: string, budgetChars: number) => Promise<string>;
  /** Keep the task brief (the FIRST user message) even when a nudge is the latest turn. */
  pinTaskBrief?: boolean;
  /**
   * A run with `RunPolicy.modelHandoff` re-packs its context for the incoming model and, by default, does no ordinary compaction (its
   * session folds). A surface whose session folds THROUGH the agent (the on-prem channel) says so here: the same hook then also folds
   * the transcript when it outgrows the serving model's window, with the surface's summarizer.
   */
  fold?: true;
}

/** True when the run's policy carries a cost lever by id. */
function leverOn(ctx: PolicyContext, id: CostLeverId): boolean {
  return ctx.policy.levers.includes(id);
}

/**
 * The summarizer for the dropped middle, through the run's own model transport — the
 * source's gateway summarizer (`buildGatewaySummarizer`) with the same request
 * (`compactionSummaryRequest`). A transport that fails or answers nothing returns null,
 * and the packer falls back to recall, then the elision marker.
 */
function transportSummarizer(ctx: PolicyContext): CompactionSummarizer {
  return async (conversationText) => {
    const request = compactionSummaryRequest(conversationText);
    try {
      // A surface that shows its turns to a person answers a summary on its own path.
      const model = ctx.ports.model;
      // The summary rides the model the run is on and the routing it asked for — its pin and
      // how strictly, the models it routes around — never a fresh Auto pick that could land on
      // a model the run avoids. The policy's own ask (`turnRouting`), so a pin it released stays released.
      const routing = ctx.state.model ? turnRouting(ctx.state.model, false) : undefined;
      const asked = {
        messages: request.messages,
        maxTokens: request.max_tokens,
        // A summary samples as the role table's utility row (D4), never the run's override: it is not one of the run's turns.
        sampling: samplingFor("utility"),
        ...(routing?.model ? { model: routing.model, strict: routing.strict } : {}),
        ...(routing && routing.excludeModels.length > 0 ? { excludeModels: routing.excludeModels } : {}),
      };
      const send = (maxTokens: number | undefined) => {
        const sent = { ...asked, ...(maxTokens !== undefined ? { maxTokens } : {}) };
        return model.summarize ? model.summarize(sent, ctx.signal) : model.complete(sent, ctx.signal);
      };
      // The summary is a PAID call: held at its size (input + the reply it is capped to) and charged from its usage, as a turn is; a
      // hold refused for good makes no call (the packer falls back to recall, then the elision marker).
      const size = turnSizeOf({
        transcript: [],
        extra: request.messages.map((message) => String(message.content)).join("\n"),
        maxOutputTokens: request.max_tokens,
        model: routing?.model ?? servingModel(ctx),
        conservative: true,
      });
      const completion = ctx.paid ? await ctx.paid(size, send) : await send(undefined);
      if (!completion) return null;
      const text = completion.content?.trim();
      return text ? text : null;
    } catch {
      return null; // the packer's fallback chain owns a failed summary
    }
  };
}

/** The recall note for the latest directive, from the run's `memory` capability. */
function capabilityRecall(ctx: PolicyContext): ((query: string, budgetChars: number) => Promise<string>) | undefined {
  const memory = ctx.ports.capabilities?.memory;
  if (!memory) return undefined;
  return async (query, budgetChars) => {
    const result = await memory.recall(query, RECALL_LIMIT);
    if (!result.ok || !result.entries?.length) return "";
    return result.entries.map((e) => `- ${e.key}: ${e.content}`).join("\n").slice(0, budgetChars);
  };
}

/**
 * Decide the compaction options for this run: the serving model's window, the reserve,
 * the advertised tool schemas, the C2/C9 cost levers and the cost cap.
 */
export function compactionOptions(ctx: PolicyContext, opts: CompactionHookOptions = {}) {
  // The model about to serve: what the model policy last settled on (a failover moves
  // it), else the pin. Its window caps the budget.
  const model = servingModel(ctx);
  const window = ctx.ports.model.window?.(model);
  const recall = opts.recall ?? capabilityRecall(ctx);
  // The reply reserve (`replyReserve`): the host-neutral floor unless the surface bounded its replies lower. The run's token BUDGET is
  // a cost ceiling, not a reply size.
  const reserve = replyReserve(ctx);
  return {
    ...CLOUD_COMPACT_DEFAULTS,
    maxTokens: opts.maxTokens ?? ctx.policy.budgets.tokens ?? CLOUD_COMPACT_DEFAULTS.maxTokens,
    contextWindow: window,
    priceTierBoundary: leverOn(ctx, C9_TIER_LEVER) ? opts.priceTierBoundary ?? priceTierBoundary(model) : undefined,
    reserveOutputTokens: reserve,
    tools: ctx.tools as unknown,
    ...(leverOn(ctx, C2_MASK_LEVER) ? { maskObservationsAfterTurns: OBSERVATION_MASK_TURNS } : {}),
    summarize: opts.summarize ?? transportSummarizer(ctx),
    ...(recall ? { recall } : {}),
    pinTaskBrief: opts.pinTaskBrief ?? true,
    timeoutMs: CLOUD_COMPACT_DEFAULTS.timeoutMs,
  };
}

/**
 * The compaction hook, as WS2a lands it. Compacts the run's transcript when it
 * outgrows the budget, never dropping the system prompt or the current task, and
 * returns the compacted rows with what it dropped and the reserve it held back.
 * Returns nothing when the transcript already fits. A run whose policy names
 * `modelHandoff` re-packs the context when the serving model changes (`./modelHandOff`) and, unless
 * the surface asks for the ordinary fold too (`CompactionHookOptions.fold`), does nothing else:
 * its session owns the folding.
 */
export function createCompactionHook(hookOptions: CompactionHookOptions = {}): CompactionHook {
  if (hookOptions.history) return createHistoryCompactionHook(hookOptions.history);
  return {
    async compact(ctx: PolicyContext): Promise<CompactionResult | void> {
      let handed: CompactionResult | undefined;
      if (ctx.policy.modelHandoff) {
        handed = (await handOff(ctx)) || undefined;
        // A hand-off that packed the context for the incoming window is already a fold.
        if (!hookOptions.fold || (handed && !handed.noteOnly)) return handed;
      }
      const options = compactionOptions(ctx, hookOptions);
      const folded = await foldRows(handed ? handed.messages : ctx.messages, options, options.summarize);
      // `folded.messages` converts the folded rows when read: it is read only below the two returns, so a turn that fits converts none.
      const { result, fold } = folded;
      if (result.budgetExceeded) {
        return handed ?? {
          messages: [...ctx.messages], dropped: 0, budgetExceeded: result.budgetExceeded,
          beforeTokens: result.beforeTokens, afterTokens: result.afterTokens,
        };
      }
      if (!result.compacted) return handed;
      return {
        messages: folded.messages,
        dropped: result.droppedMessages,
        reserveTokens: options.reserveOutputTokens,
        beforeTokens: result.beforeTokens,
        afterTokens: result.afterTokens,
        summarized: result.summarized,
        ...(result.maskedObservations ? { masked: result.maskedObservations } : {}),
        ...(fold ? { note: fold.note, covered: fold.covered } : {}),
      };
    },
  };
}

/** The compaction hook with the run's own transport as the summarizer. A surface with its own summary model binds it with {@link createCompactionHook}. */
export const compactionHook: CompactionHook = createCompactionHook();

export {
  CLOUD_COMPACT_DEFAULTS,
  compactMessages,
  compactionBudget,
  elideToFit,
  maskOldObservations,
  toolsTokensOf,
  compactionSummaryRequest,
  COMPACTION_SUMMARY_SYSTEM,
} from "./compact.js";
export {
  compactReserveTokens,
  compactionReserve,
  ensureCompactionReserveTokens,
  resolveCompactionReserveTokensFloor,
  DEFAULT_COMPACT_RESERVE_TOKENS,
  DEFAULT_PI_COMPACTION_RESERVE_TOKENS_FLOOR,
} from "./reserve.js";
export { packHandoff, handoffBudget, defaultEstimateTokens } from "./pack.js";
export { foldOf, foldRows, type FoldMark, type FoldResult } from "./fold.js";
export type { CompactionSummarizer, CompactOptions } from "./compact.js";
export type { PackMessage, PackInput, PackResult, TokenEstimator } from "./pack.js";
