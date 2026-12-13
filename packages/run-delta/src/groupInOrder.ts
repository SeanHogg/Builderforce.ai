/**
 * `items` bucketed by `groupOf`, in the order `groups` lists them, empty groups dropped. Order inside a group is kept.
 * The one "ordered, non-empty buckets" shape a panel renders (run-delta findings by lineage, environment services by kind). Pure.
 */
export function groupInOrder<G extends string, T>(
  groups: readonly G[],
  items: readonly T[],
  groupOf: (item: T) => G,
): Array<{ group: G; items: T[] }> {
  return groups.map((group) => ({ group, items: items.filter((item) => groupOf(item) === group) })).filter((entry) => entry.items.length > 0);
}
