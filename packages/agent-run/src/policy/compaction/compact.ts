/**
 * policy/compaction/compact — the cloud compaction behaviour.
 *
 * A faithful, dependency-free port of `api/src/application/llm/compactMessages.ts`
 * (PRD 35 WS2a). The cloud loop compresses a multi-turn transcript to fit a token
 * budget: an overflowing middle is packed (never dropping the system prompt, the
 * latest directive, the recent tail, or tool-call pairing), the dropped middle
 * becomes ONE note (the summarizer's memory, else the caller's recall, else an
 * elision marker — so correctness never depends on an LLM call), and bulky tool
 * results are truncated in place only when packing alone cannot fit.
 *
 * What is intentionally NOT carried over, because it is the cloud service's wiring,
 * not the policy: the gateway summarizer (`buildGatewaySummarizer`, which a consumer
 * passes as `summarize` — the hook binds the run's own `ModelTransport`), the
 * specialist eval-case capture, and the API vendor registry's catalog window (the
 * window here is `ModelTransport.window()`, passed as `contextWindow`). The budget rule
 * IS carried — {@link compactionBudget} is the source's, C9 included: the long-context
 * price-tier boundary (`@builderforce/model-catalog`) caps it while the lever is on
 * (`@builderforce/cost-levers`), exactly as the source decides it.
 *
 * The packer is `packHandoff` (`@seanhogg/builderforce-memory/handoff`, bound in
 * `./pack.js`) and the budget is `handoffTokenBudget` (`@builderforce/run-policy`) —
 * the same two pure functions the source imports, never a second copy of either.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser
 * and Node.
 */

import { DEFAULT_HANDOFF_RESERVE_TOKENS, handoffTokenBudget } from '@builderforce/run-policy';
import { priceTierBoundary } from '@builderforce/model-catalog';
import { isCostLeverOn } from '@builderforce/cost-levers';
import type { CostLeverId } from '../../contract.js';
import { defaultEstimateTokens, packHandoff, type PackMessage } from './pack.js';
import { packRowTokens, packRowsTokens, toolListTokens } from './tokenMemo.js';

/** Cost lever C9 - cap the budget at the model's long-context price-tier boundary. */
export const C9_TIER_LEVER: CostLeverId = 'c9_price_tier_budget';

/**
 * The row that IS the task: the one the surface marked (`RunMessage.task` - a surface that opens with a prior conversation marks the
 * CURRENT request, not an old message), else the FIRST real user row. A surface's custom row (a bash execution, a summary) is never it.
 * The compaction pins it, and so does the model hand-off.
 */
export function taskRowIndex(rows: ReadonlyArray<{ role?: unknown; task?: unknown; custom?: unknown }>): number {
  const marked = rows.findIndex((m) => m.task === true);
  return marked >= 0 ? marked : rows.findIndex((m) => m.role === 'user' && m.custom !== true);
}

/** One transcript row, in the OpenAI-style shape the packer speaks. */
type Msg = Record<string, unknown>;

/**
 * Compress a chunk of conversation text into a concise memory. Returns null to
 * signal "couldn't summarize" so the caller falls back to recall / elision.
 */
export type CompactionSummarizer = (conversationText: string, ctx?: { tenantId?: string | number | null }) => Promise<string | null>;

export interface CompactOptions {
  /** Compact only when the messages estimate exceeds this token budget — the cost cap. */
  maxTokens: number;
  /** The model about to serve, when the caller knows it: its long-context price tier
   *  caps the budget while cost lever C9 is on for `env` / `tenantId`. */
  targetModel?: string;
  /** The serving model's context window (`ModelTransport.window()`): less
   *  `reserveOutputTokens`, it caps the budget when smaller than `maxTokens`. */
  contextWindow?: number;
  /** The run's `ModelTransport.window` port: with no `contextWindow`, the window of
   *  `targetModel` is read through it (the source read the API's vendor catalog). */
  window?: (model: string) => number | undefined;
  /** The lever environment C9 is read from. Absent = the caller did not opt in: no tier cap. */
  env?: unknown;
  /** The tenant the run bills to — buckets a partial C9 rollout. */
  tenantId?: string | number | null;
  /** A price-tier boundary the caller already resolved (its C9 lever on). Used when
   *  `targetModel` + `env` do not decide one. Absent = no tier cap. */
  priceTierBoundary?: number;
  /** Tokens held back for the reply when sizing to the window. */
  reserveOutputTokens?: number;
  /** Memory recall for the latest directive (an Evermind context source), at most
   *  `budgetChars` long — the note when the summarizer is absent or fails. */
  recall?: (query: string, budgetChars: number) => Promise<string>;
  /** Ceiling (ms) on each of the summarize / recall calls. */
  timeoutMs?: number;
  /** The tool schemas the request will advertise — their size is charged against the
   *  budget, so a tool-heavy request is packed tighter instead of 413ing upstream. */
  tools?: unknown;
  /** Cost lever C2: mask tool results older than this many assistant turns (the
   *  boundary advances in steps of the same size) BEFORE packing. Absent = no masking. */
  maskObservationsAfterTurns?: number;
  /** Keep the task brief (the FIRST user message) through packing even when a later
   *  nudge/steer is the latest directive. Absent = only the latest directive is kept. */
  pinTaskBrief?: boolean;
}

/** Defaults for the cloud coding loop. ~40K keeps a run comfortably inside the
 *  mid-window models (128K) with headroom, well under the 97K that 413'd, while
 *  leaving enough recent context to keep working. */
export const CLOUD_COMPACT_DEFAULTS: CompactOptions = {
  maxTokens: 40_000,
  reserveOutputTokens: DEFAULT_HANDOFF_RESERVE_TOKENS,
  timeoutMs: 30_000,
};

export interface CompactResult {
  messages: Msg[];
  compacted: boolean;
  /** True when the middle was compressed via the summarizer (vs recall / elision). */
  summarized: boolean;
  beforeTokens: number;
  afterTokens: number;
  /** Present when even the protected rows and advertised tools exceed the effective input budget. */
  budgetExceeded?: { limitTokens: number; estimatedTokens: number };
  /** Messages removed (the middle collapsed to one memory note). */
  droppedMessages: number;
  /** Tool results replaced by a one-line placeholder ({@link maskOldObservations}). */
  maskedObservations?: number;
}

/** THE estimator — gate, packer and reporting all count with it (the packer's own). */
const estimateTokens = defaultEstimateTokens;

/** Tokens the advertised tool schemas cost. A schema already seen is never serialized again (`toolListTokens`), list or not. */
export function toolsTokensOf(tools: unknown): number {
  if (tools == null || (Array.isArray(tools) && tools.length === 0)) return 0;
  return toolListTokens(tools);
}

/** Tokens the messages cost, counted exactly as the packer counts them; an unchanged row is counted once (`packRowsTokens`). */
function messagesTokens(messages: readonly Msg[]): number {
  return packRowsTokens(messages);
}

const elisionNote = (chars: number): string => ` …[${chars} chars elided to fit the context budget]`;

/** Progressively tighter per-message caps for the truncation fallback. */
const ELIDE_CAPS = [4_000, 1_000, 200] as const;

/**
 * The truncation fallback: shrink string content of tool results first (largest first,
 * oldest breaking ties), then of other unpinned messages, through progressively tighter
 * caps until the messages fit `budget`. The system message(s) and the latest user
 * directive are never touched, and no message is removed, so tool-call pairing cannot
 * break. Returns the input when nothing shrank.
 */
export function elideToFit(messages: readonly Msg[], budget: number, pinnedBrief?: Msg): Msg[] {
  const out = [...messages];
  let latestUser = -1;
  for (let i = out.length - 1; i >= 0; i--) if (out[i]?.role === 'user') { latestUser = i; break; }
  const candidates = (toolsOnly: boolean): number[] =>
    out
      .map((m, i) => ({ m, i }))
      .filter(({ m, i }) => i !== latestUser && m !== pinnedBrief && m.role !== 'system' && typeof m.content === 'string'
        && (toolsOnly ? m.role === 'tool' : m.role !== 'tool'))
      .sort((a, b) => (b.m.content as string).length - (a.m.content as string).length || a.i - b.i)
      .map(({ i }) => i);
  let total = messagesTokens(out);
  for (const toolsOnly of [true, false]) {
    for (const cap of ELIDE_CAPS) {
      for (const i of candidates(toolsOnly)) {
        if (total <= budget) return out;
        const msg = out[i]!;
        const content = msg.content as string;
        if (content.length <= cap) continue;
        const next = { ...msg, content: content.slice(0, cap) + elisionNote(content.length - cap) };
        total += messagesTokens([next]) - messagesTokens([msg]);
        out[i] = next;
      }
    }
  }
  return out;
}

/** Steps the observation-mask boundary advances in (cost lever C2). */
export const OBSERVATION_MASK_TURNS = 6;
const MASK_PREFIX = '[masked tool output';
/** Results smaller than this cost less to keep than to mask. */
const MIN_MASK_CHARS = 400;

/**
 * Observation masking (cost lever C2): replace the content of tool results older than
 * `turns` assistant turns with ONE line naming the tool, a short summary of its
 * arguments and the original size. The message itself stays, so tool-call pairing is
 * untouched. The boundary is quantised to whole steps of `turns`, so the transcript
 * prefix is rewritten once every `turns` turns rather than every turn — keeping the
 * cached prefix stable in between. Idempotent; returns the input array when nothing changed.
 */
export function maskOldObservations(messages: readonly Msg[], turns = OBSERVATION_MASK_TURNS): { messages: Msg[]; masked: number } {
  const scan = new ObservationScan();
  messages.forEach((row, index) => scan.visit(row, index));
  return scan.finish(messages, turns);
}

type Call = { name?: string; arguments?: string };
type Candidate = { index: number; ordinal: number; call: Call | undefined; length: number };

/** Keep only potential replacements while counting tokens. Bind the call at the result,
 * since a later turn can reuse its id. The final assistant count decides the boundary. */
class ObservationScan {
  private ordinal = 0;
  private readonly calls = new Map<string, Call | undefined>();
  private readonly candidates: Candidate[] = [];

  visit(row: Msg, index: number): void {
    if (row.role === 'assistant') {
      this.ordinal++;
      if (Array.isArray(row.tool_calls)) {
        for (const tc of row.tool_calls) if (tc.id) this.calls.set(tc.id, tc.function);
      }
    } else if (row.role === 'tool' && typeof row.content === 'string' &&
               row.content.length >= MIN_MASK_CHARS && !row.content.startsWith(MASK_PREFIX)) {
      const call = this.calls.get(typeof row.tool_call_id === 'string' ? row.tool_call_id : '');
      this.candidates.push({ index, ordinal: this.ordinal, call, length: row.content.length });
    }
  }

  finish(messages: readonly Msg[], turns: number): { messages: Msg[]; masked: number } {
    const boundary = Math.floor(this.ordinal / turns) * turns - turns;
    let masked = 0;
    let out: Msg[] | undefined;
    for (const { index, ordinal, call, length } of this.candidates) {
      if (turns <= 0 || boundary <= 0 || ordinal > boundary) break;
      const args = (call?.arguments ?? '').replace(/\s+/g, ' ').slice(0, 120);
      out ??= messages.slice();
      out[index] = { ...messages[index], content: `${MASK_PREFIX}: ${call?.name ?? 'tool'}(${args}) — ${length} chars; re-run the tool to see it again]` };
      masked++;
    }
    return { messages: out ?? messages as Msg[], masked };
  }
}

/** Render a slice of the conversation as role-tagged text for the summarizer, with
 *  per-message + total caps so the summarization call itself stays bounded. */
function renderForSummary(middle: readonly Msg[]): string {
  const PER_MSG = 1_500;
  const TOTAL = 30_000;
  const parts: string[] = [];
  let total = 0;
  for (const m of middle) {
    const role = typeof m.role === 'string' ? m.role : 'unknown';
    let body = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
    if (Array.isArray(m.tool_calls)) body += ` [called: ${(m.tool_calls as Array<{ function?: { name?: string } }>).map((t) => t.function?.name ?? '?').join(', ')}]`;
    const line = `${role}: ${body.slice(0, PER_MSG)}`;
    if (total + line.length > TOTAL) break;
    parts.push(line);
    total += line.length;
  }
  return parts.join('\n');
}

/**
 * The token budget: the smallest of the cost cap, the serving model's window (less the
 * reply reserve) and — while cost lever C9 is on — its long-context price-tier
 * boundary. The bound arithmetic is the shared hand-off rule (`@builderforce/run-policy`
 * `handoffTokenBudget`); nothing to bound by ⇒ the cost cap. The source's
 * `compactionBudget`, with the window taken from the run's transport.
 */
export function compactionBudget(opts: CompactOptions): number {
  const tierCap = opts.targetModel && opts.env !== undefined && isCostLeverOn(opts.env, 'c9_price_tier_budget', opts.tenantId);
  const boundary = tierCap && opts.targetModel ? priceTierBoundary(opts.targetModel) : opts.priceTierBoundary;
  return handoffTokenBudget({
    costCapTokens: opts.maxTokens,
    contextWindow: opts.contextWindow ?? (opts.targetModel ? opts.window?.(opts.targetModel) : undefined),
    reserveOutputTokens: opts.reserveOutputTokens,
    ...(boundary !== undefined ? { priceTierBoundary: boundary } : {}),
  }) ?? opts.maxTokens;
}

/**
 * Compact `messages` to fit the budget ({@link compactionBudget}), preserving the
 * system prompt, the latest directive, the recent tail and tool-call pairing. Returns
 * the input unchanged (compacted: false) when already within budget.
 */
export async function compactMessages(
  messages: readonly Msg[],
  opts: CompactOptions = CLOUD_COMPACT_DEFAULTS,
  summarize?: CompactionSummarizer,
): Promise<CompactResult> {
  return compactOwnedMessages([...messages], opts, summarize);
}

/** The caller transfers its fresh array to the result. Rows are still shared and never edited in place. */
export async function compactOwnedMessages(
  messages: Msg[],
  opts: CompactOptions,
  summarize?: CompactionSummarizer,
): Promise<CompactResult> {
  const toolsTokens = toolsTokensOf(opts.tools);
  const observations = opts.maskObservationsAfterTurns ? new ObservationScan() : undefined;
  let beforeTokens = toolsTokens;
  for (let i = 0; i < messages.length; i++) {
    const row = messages[i]!;
    beforeTokens += packRowTokens(row);
    observations?.visit(row, i);
  }
  const budget = compactionBudget(opts);
  const overflow = (estimatedTokens: number) => estimatedTokens > budget
    ? { budgetExceeded: { limitTokens: budget, estimatedTokens } }
    : {};
  const untouched = (): CompactResult =>
    ({ messages, compacted: false, summarized: false, beforeTokens, afterTokens: beforeTokens, droppedMessages: 0, ...overflow(beforeTokens) });
  // C2: mask stale observations first; packing (and its LLM summary) is the fallback
  // only when masking alone does not fit the budget.
  const mask = observations?.finish(messages, opts.maskObservationsAfterTurns!) ?? { messages, masked: 0 };
  const source = mask.messages;
  const maskedTokens = mask.masked > 0 ? messagesTokens(source) + toolsTokens : beforeTokens;
  if (source.length === 0 || maskedTokens <= budget) {
    return mask.masked > 0
      ? { messages: source, compacted: true, summarized: false, beforeTokens, afterTokens: maskedTokens, droppedMessages: 0, maskedObservations: mask.masked }
      : untouched();
  }
  // The task brief is the row the surface marked as the task (`RunMessage.task` — a
  // surface that opens with a prior conversation marks the CURRENT request, not an old
  // message), else the FIRST user message; after a stall nudge or steer it is no longer
  // the latest directive the packer protects, so it is pinned explicitly.
  const briefIdx = opts.pinTaskBrief ? taskRowIndex(source) : -1;
  const brief = briefIdx >= 0 ? source[briefIdx] : undefined;

  const pack = await packHandoff({
    messages: source as unknown as readonly PackMessage[],
    ...(brief ? { pinned: (_m: PackMessage, i: number) => i === briefIdx } : {}),
    targetContextTokens: budget,
    reserveOutputTokens: 0,
    toolsTokens,
    estimateTokens,
    ...(summarize
      ? {
          summarize: async (dropped: readonly PackMessage[]) => {
            const summary = await summarize(renderForSummary(dropped as unknown as Msg[]), { tenantId: opts.tenantId }).catch(() => null);
            return summary && summary.trim()
              ? `[Compressed memory of ${dropped.length} earlier step(s) — the task and recent steps are retained verbatim]\n${summary.trim()}`
              : '';
          },
        }
      : {}),
    ...(opts.recall ? { recall: opts.recall } : {}),
    ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}),
  });
  // Packing dropped nothing (or could not fit even the pinned anchors): start from the
  // original transcript and truncate bulky tool results instead of shipping it over cap.
  const packed = pack.dropped > 0 ? (pack.messages as unknown as Msg[]) : [...source];
  const messageBudget = Math.max(0, budget - toolsTokens);
  const out = !pack.fits || messagesTokens(packed) > messageBudget ? elideToFit(packed, messageBudget, brief) : packed;
  const elided = out.some((m, i) => m !== packed[i]);
  if (pack.dropped === 0 && !elided && mask.masked === 0) return untouched();
  const afterTokens = messagesTokens(out) + toolsTokens;
  if (afterTokens > budget) return untouched();
  return {
    messages: out,
    compacted: true,
    summarized: pack.summarized && pack.dropped > 0,
    beforeTokens,
    afterTokens,
    droppedMessages: pack.dropped,
    ...(mask.masked > 0 ? { maskedObservations: mask.masked } : {}),
  };
}

export { COMPACTION_SUMMARY_SYSTEM, compactionSummaryRequest, type CompactionSummaryRequest } from "./summary.js";
