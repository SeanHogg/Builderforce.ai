/** A one-level copy of a record body: a new array or a new object, so a caller cannot replace the owner's own fields. */
export function shallowCopy<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice() as T;
  return { ...(value as object) } as T;
}
