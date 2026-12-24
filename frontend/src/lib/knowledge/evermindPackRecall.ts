/**
 * The knowledge packs an Evermind node chose (PRD 40), as stored on the node (`data.knowledgePacks`).
 *
 * The selection FILTERS the ONE shared knowledge recall (`canvasMemoryPorts.ts` → `webKnowledgeRecallSource`
 * → `browserKnowledgeIndex({ packIds })`): a non-empty selection merges only those packs, an empty one every
 * project pack. It is never merged into the Evermind memory recall a second time.
 */

/** The pack root ids an Evermind node selected (`data.knowledgePacks`), tolerant of any stored shape. */
export function selectedPacksOf(data: { knowledgePacks?: unknown }): string[] {
  const raw = data.knowledgePacks;
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
}

/** The packs chosen by the board's Evermind node(s) of `projectId` (`resourceId` = `evermind:<id>`), de-duplicated. */
export function selectedPacksForProject(
  nodes: ReadonlyArray<{ data: { kind?: unknown; resourceId?: unknown; knowledgePacks?: unknown } }>,
  projectId: number | null,
): string[] {
  if (projectId == null) return [];
  const resource = `evermind:${projectId}`;
  return [...new Set(nodes.filter((n) => n.data.kind === 'evermind' && n.data.resourceId === resource).flatMap((n) => selectedPacksOf(n.data)))];
}
