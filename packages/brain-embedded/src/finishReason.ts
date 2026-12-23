/**
 * The finish-reason reading is owned by `@builderforce/agent-loop` (`finishReason.ts`): every
 * model transport — this streaming client and the agent environment's JSON relay — asks the
 * same question, so there is ONE answer. Re-exported here for this package's callers and its
 * public `index.ts`; the one thing added is the adapter from this client's result shape.
 */
import { completionInterruption as interruptionOf, type TurnInterruption } from '@builderforce/agent-loop';

export { turnInterruption, isTruncatedTurn, isMalformedToolCall, type TurnInterruption } from '@builderforce/agent-loop';

/**
 * The reason a streamed COMPLETION was cut short: its finish reason, or its completion tokens
 * reaching the ceiling the gateway's terminal frame names (`gateway.maxTokens`) — see the shared
 * `completionInterruption` for the 2026-12-23 incident it answers.
 */
export function completionInterruption(result: {
  finishReason: string | null | undefined;
  usage?: { completion?: number };
  gateway?: { maxTokens?: number };
}): TurnInterruption | null {
  return interruptionOf({ finishReason: result.finishReason, completionTokens: result.usage?.completion, maxTokens: result.gateway?.maxTokens });
}
