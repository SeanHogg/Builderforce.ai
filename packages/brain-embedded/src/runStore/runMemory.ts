/**
 * What project MEMORY does for one run — the Evermind recall before the first turn, the
 * memory-first answer that can skip the model entirely, and the learn / reconcile
 * provenance (plus the answer-cache write) after a reply settles.
 */

import { countReconciledMemories, type EvermindRecallResult } from '@seanhogg/builderforce-memory/evermind';
import type { BrainMessage } from '../types';
import type { BrainToolSpec, ChatCompletionMessage } from '../streamChatCompletion';
import type { EvermindRunHooks, MemoryFirstAnswer } from '../evermindMemory';
import { fitRecall } from '../windowFit/fitRecall';
import { heldContextWindow } from '../windowFit/modelWindow';
import { packBudgetTokens } from '../windowFit/packForModel';
import { RECALL_TOKEN_BUDGET } from '@builderforce/agent-run';
import { transcriptTokens } from '@seanhogg/builderforce-memory/working';
import type { RunCell } from './runCell';
import { nowIso, pushTrace, runTrace } from './runCells';
import { readFileAnchors } from './answerAnchors';
import { latestUserText } from './convoText';
import type { BrainRunRequest } from './runTypes';
import type { BrainRunContext } from './brainRunContext';
import { adoptAnswerWithoutModel } from './adoptAnswer';
import { bounded, PREFLIGHT_PROBE_MS } from './deadline';
import { MAX_RECALL_HINT_CHARS, recallQuery } from '@builderforce/agent-run/recall';

// The recall query is the agent's, once (`@builderforce/agent-run/recall`); re-exported for the callers that import it from here.
export { MAX_RECALL_HINT_CHARS, recallQuery };

/** The pre-turn recall, the memory block it adds to the prompt, and that block's cost. */
export interface RunRecall {
  recalled: EvermindRecallResult | null;
  /** The memory block for this run's prompt (after the history under `b1_stable_prefix`,
   *  else in the system prompt — see `runPreamble`), or null when nothing was recalled. */
  block: string | null;
  /** The prompt tokens the block adds to EVERY call of this run — the cost side of
   *  recall, sent with each call beside what compaction saved it. */
  blockTokens: number;
  selected?: EvermindRecallResult['items'];
}

/** Limit recall by the held model window without a runtime probe. The later window-fit
 * stage accounts for any further directives or model swaps. */
export function openingRecallBudget(req: BrainRunRequest, convo: ChatCompletionMessage[], system: string, tools?: BrainToolSpec[]): number {
  if (!req.model || (!req.evermind?.recall && !req.recall)) return RECALL_TOKEN_BUDGET;
  const contextTokens = heldContextWindow(req.model, req.windowSources);
  if (contextTokens === undefined) return RECALL_TOKEN_BUDGET;
  const available = packBudgetTokens({
    to: req.model, contextTokens, ...(tools ? { tools } : {}), ...(req.maxTokens ? { maxTokens: req.maxTokens } : {}),
  });
  const used = transcriptTokens([{ role: 'system', content: system }, ...convo]);
  return Math.max(0, Math.min(RECALL_TOKEN_BUDGET, available - used));
}

/**
 * Evermind recall — before the FIRST turn, ask the project's self-learning model
 * which learned memories are relevant to this request. When it returns some, we
 * (a) record a visible `recall` step and (b) hand back the block the caller injects
 * into the prompt so the recall actually GROUNDS the answer (not just a UI
 * badge). Best-effort: a non-project chat / unavailable recall / thrown fetch just
 * skips it.
 */
export async function recallForRun(
  c: RunCell,
  convo: ChatCompletionMessage[],
  evermind: EvermindRunHooks | undefined,
  hint: Promise<string | undefined>,
  remaining: () => number,
  budgetTokens: number,
): Promise<RunRecall> {
  const bare = latestUserText(convo);
  if (!evermind?.recall || !bare || c.abort?.signal.aborted) return { recalled: null, block: null, blockTokens: 0 };
  const read = async (query: string): Promise<EvermindRecallResult | null> => {
    try { return await bounded(remaining(), evermind.recall(query)); }
    catch { return null; }
  };
  // The bare read is a fallback, never a second block or a second trace.
  const initial = read(bare);
  const widened = recallQuery(bare, await hint);
  const focused = widened !== bare && remaining() > 1 && !c.abort?.signal.aborted
    ? await read(widened) : null;
  const recalled = focused ?? await initial;
  const query = focused ? widened : bare;
  if (recalled?.seeded && recalled.items.length > 0) {
    const { block, blockTokens, selected } = fitRecall(recalled.items, budgetTokens);
    if (block) {
      pushTrace(c, {
        ts: nowIso(),
        category: 'recall',
        label: 'evermind.recall',
        args: { query, version: recalled.version },
        result: {
          count: selected.length,
          version: recalled.version,
          mode: recalled.mode,
          blockTokens,
          items: selected,
        },
      });
      return { recalled, block, blockTokens, selected };
    }
  }
  return { recalled, block: null, blockTokens: 0, selected: [] };
}

/**
 * Memory-first short-circuit: if the project's OWN memory can answer this request —
 * an exact-repeat Q&A cache hit, or its Evermind SSM (opt-in) — adopt that answer and
 * SKIP the paid model entirely. This is the token-reduction core: for a repeated or
 * learned question we spend zero model tokens. Opt-in + best-effort — a host that
 * doesn't inject `answer`, a non-project chat, or a miss falls straight through to the
 * normal loop. Only attempted on the run's FIRST turn (no tool results yet).
 *
 * `toolsAvailable` is passed through HONESTLY (it is what this run can actually
 * call) because it decides how far memory is allowed to pre-empt the model: with
 * tools in play the server may only replay a cached answer, never generate a fresh
 * one from the Evermind SSM — the SSM cannot call a tool, so letting it answer
 * stranded any request whose answer lives behind one.
 *
 * The PreFetch gate's DETERMINISTIC answers (`prefetchGate.ts`, e.g. "where is X
 * defined?" from the symbol index) are asked first, by the preamble, outside the memory
 * gates. A speculative cache probe cannot claim a saving before the gate settles.
 * Only the winning answer is adopted by the preamble.
 */
export async function lookupMemoryAnswer(
  c: RunCell,
  req: BrainRunRequest,
  allTools: BrainToolSpec[] | undefined,
  memoryReplay: boolean,
  timeoutMs = PREFLIGHT_PROBE_MS,
  probe = false,
): Promise<{ query: string; answer: MemoryFirstAnswer } | null> {
  const { evermind, model } = req;
  const convo = c.transcript;
  if (!(evermind?.answer && memoryReplay && !c.abort?.signal.aborted)) return null;
  // Only attempted on the run's FIRST turn (no tool results yet) — and never when the ask
  // is an interrupted-run RESUME: the generic "Continue the task that was interrupted…" ask
  // is a near-exact repeat of the question the interrupted run already asked and answered,
  // so the Q&A cache would replay the OLD answer and the resumed run would act on a stale
  // plan instead of continuing. A resumed run always re-asks the model (chat #48534).
  const query = latestUserText(convo);
  if (!query || query.startsWith('Continue the task that was interrupted when the editor closed')) return null;
  let memAnswer: MemoryFirstAnswer | null = null;
  try {
    memAnswer = await bounded(timeoutMs, evermind.answer(query, {
      toolsAvailable: !!allTools && allTools.length > 0,
      ...(probe ? { probe: true } : {}),
      // What this turn would have run on — the saving a hit records is priced at it.
      model: model || c.lastServedModel || undefined,
    }));
  } catch { memAnswer = null; }
  return memAnswer ? { query, answer: memAnswer } : null;
}

export async function adoptMemoryAnswer(
  chatId: number, c: RunCell, req: BrainRunRequest,
  candidate: { query: string; answer: MemoryFirstAnswer } | null,
): Promise<boolean> {
  if (!candidate || c.abort?.signal.aborted) return false;
  const { query, answer: memAnswer } = candidate;
  // Visible on the timeline: memory answered, the LLM was skipped.
  return adoptAnswerWithoutModel(chatId, c, req, memAnswer.text ?? '', {
    label: memAnswer.source === 'evermind' ? 'evermind.answer' : 'memory.answer',
    args: { query },
    result: {
      source: memAnswer.source,
      ...(memAnswer.evermindVersion != null ? { version: memAnswer.evermindVersion } : {}),
      // WHICH head served it — a project can target several, so without this a
      // memory hit from a sibling IDE build's Evermind is indistinguishable from
      // the chat project's own.
      ...(memAnswer.evermindProjectId != null ? { evermindProjectId: memAnswer.evermindProjectId } : {}),
    },
  });
}

/**
 * Evermind learning + reconciliation provenance for a completed turn. Shared so EVERY
 * way a run settles — the normal final answer, a terminal `ask_user` question, and the
 * breaker-stopped forced-final synthesis — emits identical memory provenance: a
 * forced-final answer still persists server-side (its `assistantMsg` carries the
 * truthful `evermindLearn`), so it must show the same `learn`/`reconcile` steps +
 * answer-cache write as any other. The server reports the TRUTHFUL learn outcome on the
 * persisted assistant message (`evermindLearn`) — the same `learnFromBrainTurn` gate it
 * actually applies — so the `learn` step shows exactly when the server contributed. The
 * `reconcile` step stays client-side: which of the RECALLED memories this answer
 * restated (write-through).
 */
export function emitEvermindLearnReconcile(run: BrainRunContext, assistantMsg: BrainMessage | undefined, finalText: string): void {
  const { c, recalled } = run;
  const evermind = run.req.evermind;
  const learn = assistantMsg?.evermindLearn;
  if (learn?.learned) {
    pushTrace(c, {
      ts: nowIso(),
      category: 'learn',
      label: 'evermind.learn',
      // `targets` carries the per-Evermind breakdown (a project can fan out to many)
      // so the timeline can name each by id; the renderer falls back to `version` alone.
      result: { version: learn.version, queued: true, ...(learn.targets ? { targets: learn.targets } : {}) },
    });
    const injected = run.injectedMemories ?? recalled?.items;
    const reconciled = injected ? countReconciledMemories(injected, finalText) : 0;
    if (recalled && reconciled > 0) {
      pushTrace(c, {
        ts: nowIso(),
        category: 'reconcile',
        label: 'evermind.reconcile',
        result: { count: reconciled, version: learn.version },
      });
    }
  } else if (learn && learn.reason && learn.reason !== 'too-short') {
    // The turn did NOT feed the Evermind, for a project-level reason the user can act
    // on (chat not attached to a project / not seeded / frozen). Surface it as an
    // EXPLAINED muted step so "Connected, yet nothing learned" is never a silent
    // mystery again. `too-short` is mundane (a one-line turn) and intentionally not surfaced.
    pushTrace(c, {
      ts: nowIso(),
      category: 'learn',
      label: 'evermind.learn',
      result: { version: learn.version, skipped: true, reason: learn.reason, ...(learn.targets ? { targets: learn.targets } : {}) },
    });
  }

  // Remember this (question → answer) so an exact repeat short-circuits next time
  // (see the memory-first answer at loop start) — the write half of the cache. Only
  // caches genuine model answers; the server guards length + skips trivial ones.
  // Best-effort, fire-and-forget — never delays or fails the reply.
  if (evermind?.cacheAnswer && run.memoryReplay) {
    // The user's OWN request, captured before the loop — never "the latest user
    // message", which by now may be a recovery nudge the loop wrote or carry this run's
    // per-turn context block (`turnContext`). The cache is keyed on these words.
    const q = run.userRequest;
    // With what producing it cost, so every later replay is priced from a recorded figure.
    const spent = c.runUsage;
    const origin = spent.model && spent.promptTokens + spent.completionTokens > 0
      ? { model: spent.model, promptTokens: spent.promptTokens, completionTokens: spent.completionTokens }
      : undefined;
    if (q) {
      // The files this run read — the server drops the cached answer when one changes.
      const anchors = readFileAnchors(runTrace(c));
      // No origin/anchors ⇒ the two-argument call every pre-cost hook implements.
      const cached = anchors.length
        ? evermind.cacheAnswer(q, finalText, origin, anchors)
        : origin ? evermind.cacheAnswer(q, finalText, origin) : evermind.cacheAnswer(q, finalText);
      void Promise.resolve(cached).catch(() => { /* best-effort */ });
    }
  }
}
