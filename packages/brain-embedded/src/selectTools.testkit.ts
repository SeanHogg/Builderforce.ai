/**
 * Test-only: the agent's ONE selector as the Brain calls it (`run/brainPlatformTools.ts`) - the one ranker and the one required-tools
 * rule every surface shares. `selectTools.test.ts` and `selectTools.pins.test.ts` (the Brain's own) run over it, so they prove the
 * selection end to end as the Brain sees it; `packages/agent-run/test/tools` runs the same selector directly.
 */

import { DEFAULT_TOOL_LIMIT, PINNED_OVERFLOW, selectToolsForTurn as agentSelect, type SelectToolsOptions } from '@builderforce/agent-run';
import type { BrainToolSpec } from './streamChatCompletion';

export { DEFAULT_TOOL_LIMIT, PINNED_OVERFLOW };
export const selectToolsForTurn = (tools: BrainToolSpec[] | undefined, o: { query: string; limit?: number; pinned?: Iterable<string>; required?: Iterable<string> }) =>
  agentSelect(tools, { ...o, pinned: [...(o.pinned ?? [])], required: [...(o.required ?? [])] } satisfies SelectToolsOptions);
