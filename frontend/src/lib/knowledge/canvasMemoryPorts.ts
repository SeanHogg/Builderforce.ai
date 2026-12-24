import type { EvermindRunHooks } from '@seanhogg/builderforce-brain-embedded';
import type { PrefetchPort } from '@builderforce/prefetch';
import { gatedBrainMemoryHooks } from '@/lib/brainMemoryHooks';
import type { RecallSource } from '@builderforce/agent-run';
import { webKnowledgePrefetchPort, webKnowledgeRecallSource } from '@/lib/knowledge/useWebKnowledgePrefetch';

/**
 * The canvas's memory ports (PRD 51 D5): the SAME recall, memory-first answer and PreFetch the web chat and the VS Code panel pass,
 * on for the canvas too - its old opt-out is gone.
 *
 * Knowledge packs reach the turn through ONE path, the shared knowledge `recall` (`webKnowledgeRecallSource`): its browser index
 * merges the project's uploaded packs (`browserKnowledgeIndex` → `withPacks`) - the Evermind pack picker's selection (`packIds`)
 * when it chose any, else every pack. The same selection restricts `knowledge.ask` (the PreFetch port), so the answer and the recall
 * read the same packs; a selection whose packs were all deleted recalls every pack and is reported. The Evermind memory recall therefore carries the project's LEARNED memories only - merging
 * the Evermind node's selected packs into it as well put the same pack cards in front of the model twice.
 */
export function canvasMemoryPorts(input: {
  projectId: number | null;
  persistence: 'local' | 'server';
  memoryEnabled: boolean;
  /** The board's Evermind pack selection (`selectedPacksForProject`); empty/absent ⇒ every project pack. */
  packIds?: readonly string[];
}): { evermind?: EvermindRunHooks; prefetch?: PrefetchPort; recall?: RecallSource } {
  if (input.persistence !== 'server' || input.projectId == null) return {};
  const prefetch = webKnowledgePrefetchPort(input.projectId, input.packIds);
  // The web chat's own knowledge recall (OWN-G010): the same browser index, read into the run's context pack before turn 1.
  // It is the project's grounding, like PreFetch, so it does not ride the Evermind memory switch.
  const recall = webKnowledgeRecallSource(input.projectId, input.packIds);
  // The web chat's own builder and memory gate (`gatedBrainMemoryHooks`): recall, the memory-first answer and the answer-cache write (learn).
  const hooks = gatedBrainMemoryHooks({ projectId: input.projectId, memoryEnabled: input.memoryEnabled });
  return {
    ...(hooks ? { evermind: hooks } : {}),
    ...(prefetch ? { prefetch } : {}),
    ...(recall ? { recall } : {}),
  };
}
