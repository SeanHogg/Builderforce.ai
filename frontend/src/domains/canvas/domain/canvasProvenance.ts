/**
 * Which changed objects get a "Changed with Brain" provenance edge.
 *
 * Every added or changed object used to get one, so a team with six explicitly connected
 * agents gained seven extra edges (13 connections instead of 6, 2026-12-08). An object
 * that is the TARGET of an explicit connection made this same turn is already reachable
 * from the object that holds it, so it needs no provenance edge of its own; the container
 * (the source) still gets one. Provenance edges are therefore not duplicated for
 * explicitly connected objects, and the connection count reports only real relationships.
 */
export function provenanceTargets(
  changedIds: Iterable<string>,
  explicitEdges: ReadonlyArray<{ source: string; target: string }>,
): string[] {
  const reachable = new Set(explicitEdges.map((edge) => edge.target));
  return [...changedIds].filter((id) => !reachable.has(id));
}
