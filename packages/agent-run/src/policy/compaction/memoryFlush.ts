import { handoffTokenBudget } from "@builderforce/run-policy";
import { resolveCompactionReserveTokensFloor, type CompactionReserveConfig } from "./reserve.js";

export const DEFAULT_MEMORY_FLUSH_SOFT_TOKENS = 4_000;

interface MemoryFlushOptions {
  enabled?: boolean;
  softThresholdTokens?: number;
  prompt?: string;
  systemPrompt?: string;
}

type MemoryFlushConfig = CompactionReserveConfig & {
  agents?: { defaults?: { compaction?: { memoryFlush?: MemoryFlushOptions } } };
};

export interface MemoryFlushSettings {
  enabled: boolean;
  softThresholdTokens: number;
  prompt: string;
  systemPrompt: string;
  reserveTokensFloor: number;
}

/** Resolve policy before a host makes the flush turn. Its destination and silence token are supplied by the host. */
export function preCompactionMemoryFlushSettings(
  cfg: MemoryFlushConfig | undefined,
  prompts: { prompt: string; systemPrompt: string; silentReplyToken: string },
): MemoryFlushSettings | null {
  const flush = cfg?.agents?.defaults?.compaction?.memoryFlush;
  if (flush?.enabled === false) return null;

  const soft = flush?.softThresholdTokens;
  const softThresholdTokens = typeof soft === "number" && Number.isFinite(soft) && soft >= 0
    ? Math.floor(soft)
    : DEFAULT_MEMORY_FLUSH_SOFT_TOKENS;
  const { silentReplyToken } = prompts;
  const withSilenceHint = (text: string) => text.includes(silentReplyToken)
    ? text
    : `${text}\n\nIf no user-visible reply is needed, start with ${silentReplyToken}.`;

  return {
    enabled: true,
    softThresholdTokens,
    prompt: withSilenceHint(flush?.prompt?.trim() || prompts.prompt),
    systemPrompt: withSilenceHint(flush?.systemPrompt?.trim() || prompts.systemPrompt),
    reserveTokensFloor: resolveCompactionReserveTokensFloor(cfg),
  };
}

/** An early checkpoint against the same input budget as a transcript hand-off, once per compaction. */
export function preCompactionMemoryFlushDue(input: {
  totalTokens?: number;
  contextWindowTokens: number;
  reserveTokensFloor: number;
  softThresholdTokens: number;
  compactionCount?: number;
  lastFlushedCompactionCount?: number;
}): boolean {
  const { totalTokens, compactionCount = 0, lastFlushedCompactionCount } = input;
  if (!totalTokens || totalTokens <= 0 || lastFlushedCompactionCount === compactionCount) return false;

  const contextWindow = Math.max(1, Math.floor(input.contextWindowTokens));
  const replyReserve = Math.max(0, Math.floor(input.reserveTokensFloor));
  const softReserve = Math.max(0, Math.floor(input.softThresholdTokens));
  const reserveOutputTokens = replyReserve + softReserve;
  // A window without room for input cannot support a pre-compaction turn.
  if (!(contextWindow > reserveOutputTokens)) return false;
  const budget = handoffTokenBudget({ contextWindow, reserveOutputTokens });
  return budget !== undefined && totalTokens >= budget;
}
