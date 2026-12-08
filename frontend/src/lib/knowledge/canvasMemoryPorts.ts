import type { EvermindRunHooks } from '@seanhogg/builderforce-brain-embedded';
import type { PrefetchPort } from '@builderforce/prefetch';
import { gatedBrainMemoryHooks } from '@/lib/brainMemoryHooks';
import { createWebKnowledgeClient } from '@/lib/knowledge/webKnowledgeClient';
import { selectedPacksForProject, withEvermindPacks } from '@/lib/knowledge/evermindPackRecall';
import { webKnowledgePrefetchPort } from '@/lib/knowledge/useWebKnowledgePrefetch';

/**
 * The canvas's memory ports (PRD 51 D5): the SAME recall, memory-first answer and PreFetch the web chat and the VS Code panel pass,
 * on for the canvas too - its old opt-out is gone. Only the knowledge packs the board's Evermind selected are the canvas's own data,
 * merged into the shared recall.
 */
export function canvasMemoryPorts(input: {
  projectId: number | null;
  nodes: Parameters<typeof selectedPacksForProject>[0];
  persistence: 'local' | 'server';
  memoryEnabled: boolean;
}): { evermind?: EvermindRunHooks; prefetch?: PrefetchPort } {
  if (input.persistence !== 'server' || input.projectId == null) return {};
  const prefetch = webKnowledgePrefetchPort(input.projectId);
  // The web chat's own builder and memory gate (`gatedBrainMemoryHooks`): recall, the memory-first answer and the answer-cache write (learn).
  const hooks = gatedBrainMemoryHooks({ projectId: input.projectId, memoryEnabled: input.memoryEnabled });
  return {
    ...(hooks ? { evermind: { ...hooks, recall: withEvermindPacks(hooks.recall, { client: createWebKnowledgeClient(input.projectId), selected: selectedPacksForProject(input.nodes, input.projectId) }) } } : {}),
    ...(prefetch ? { prefetch } : {}),
  };
}
