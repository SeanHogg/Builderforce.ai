/**
 * A value with every object key that `shouldOmit` names removed, at every depth: through nested objects and through
 * arrays (an array keeps its length and order; only the objects inside it lose keys). Primitives, `null` and
 * `undefined` come back as they are. Every other object (a `Date` included) is rebuilt from its own enumerable entries,
 * so the result is always a fresh structure and the input is never mutated.
 *
 * THE deep key-omit: a payload comparison that must ignore the fields a queue rewrites (media URLs) and a read that
 * must never hand back an address (email-named keys) both call it with their own key predicate.
 */
export function omitKeysDeep(value: unknown, shouldOmit: (key: string) => boolean): unknown {
  if (Array.isArray(value)) return value.map((item) => omitKeysDeep(item, shouldOmit));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !shouldOmit(key))
      .map(([key, child]) => [key, omitKeysDeep(child, shouldOmit)]),
  );
}
