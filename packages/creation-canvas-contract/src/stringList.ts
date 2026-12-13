/** The string entries of `value` when it is an array; an empty list otherwise. The one defensive read of an untyped string list. */
export const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
