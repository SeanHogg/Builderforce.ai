/**
 * The `startRun` request fields a run's spec carries as DATA (what the panel posted, or the
 * child spawner handed down), unchanged. Split out of `brainRunHost.ts`.
 */
import type { RunSpec } from "../child/childRunHost";

export function specRequestFields(p: RunSpec) {
  return {
    ...(p.maxTokens ? { maxTokens: p.maxTokens } : {}),
    ...(p.reasoning ? { reasoning: p.reasoning } : {}),
    ...(p.seed ? { seed: p.seed } : {}),
    ...(p.priorResearch ? { priorResearch: p.priorResearch } : {}),
    ...(p.userTurn != null ? { userTurn: p.userTurn } : {}),
    ...(p.seedIds ? { seedIds: p.seedIds } : {}),
    ...(p.injectedTurnIds?.length ? { injectedTurnIds: p.injectedTurnIds } : {}),
    ...(p.userTurnMessageId != null ? { userTurnMessageId: p.userTurnMessageId } : {}),
    projectId: p.projectId ?? null,
    ...(p.chatMode ? { chatMode: p.chatMode } : {}),
    ...(p.child ? { lineage: p.child.lineage } : {}),
    ...(p.childWorkRefs?.length ? { childWorkRefs: p.childWorkRefs } : {}),
    ...(p.excludeModels?.length ? { excludeModels: p.excludeModels } : {}),
    ...(p.excludeModelsBinding ? { excludeModelsBinding: true } : {}),
    ...(p.onExcludedModelServed ? { onExcludedModelServed: p.onExcludedModelServed } : {}),
  };
}
