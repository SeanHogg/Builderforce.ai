/**
 * Which build a build-tool call is about: the ONE selection rule, shared by the tools themselves (`resolveCanvasBuild`, which
 * words the refusals for the model) and the World (`worldToolPlace`, which stands the agent at that build's kiosk). Pure.
 *
 * An explicit `objectId` wins; otherwise a board with exactly one build needs no argument at all; a board with none, or with
 * several and no `objectId`, picks none.
 */

export type CanvasBuildPick<T> = { build: T } | { reason: 'none' | 'unknown' | 'ambiguous' };

export function pickCanvasBuild<T extends { objectId: string }>(builds: readonly T[], objectId?: unknown): CanvasBuildPick<T> {
  if (!builds.length) return { reason: 'none' };
  if (typeof objectId === 'string' && objectId.trim()) {
    const id = objectId.trim();
    const found = builds.find((candidate) => candidate.objectId === id);
    return found ? { build: found } : { reason: 'unknown' };
  }
  if (builds.length === 1) return { build: builds[0]! };
  return { reason: 'ambiguous' };
}
