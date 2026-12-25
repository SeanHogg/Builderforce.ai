/**
 * jsonListChars - the length of `JSON.stringify(items)`, from each item's own serialized length, kept per item object.
 *
 * A JSON array is `[`, its elements' JSON joined by `,`, then `]`: k elements serialize to (sum of their lengths) + (k - 1) commas + 2
 * brackets, and an empty list to `[]` (2). An element JSON cannot represent (`undefined`, a function, a symbol) is written `null` in an
 * array, and so it is counted here. An element with its own `toJSON` is serialized under its real index key (`toJSON` is handed the
 * key) and never kept, since what it writes may depend on the key or change between calls. So the figure is exactly
 * `JSON.stringify(items).length` for every list.
 *
 * The length of each plain object element is kept in a WeakMap keyed on that object: a per-turn list of the same schemas (a fresh
 * array, a reordered or partly changed one, two lists that share some schemas) serializes only the schemas it has not seen. Nothing
 * holds an item alive, and nothing holds a list. A schema is never edited in place (the no-mutation contract, `RunMessage` in
 * `contractModel.ts`); a changed one is a new object, counted on first use.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

/** `JSON.stringify(object)` of a plain object, or -1 where it writes nothing (kept per object). */
const OBJECT_CHARS = new WeakMap<object, number>();

function hasToJSON(value: object): boolean {
  return typeof (value as { toJSON?: unknown }).toJSON === "function";
}

/** The kept serialized length of a plain object (no `toJSON`), or -1 when `JSON.stringify` writes nothing for it. */
function objectChars(value: object): number {
  let chars = OBJECT_CHARS.get(value);
  if (chars === undefined) {
    chars = JSON.stringify(value)?.length ?? -1;
    OBJECT_CHARS.set(value, chars);
  }
  return chars;
}

/** One element's length as `JSON.stringify` writes it at index `index` of an array (`null` for what JSON cannot represent). */
function itemChars(item: unknown, index: number): number {
  if (typeof item === "object" && item !== null) {
    if (!hasToJSON(item)) {
      const chars = objectChars(item);
      return chars < 0 ? 4 : chars;
    }
    // `{"<index>":<json>}` hands `toJSON` the same key the array does; an omitted property is what the array writes as `null`.
    const key = String(index);
    const wrapped = JSON.stringify({ [key]: item });
    return wrapped === "{}" ? 4 : wrapped.length - key.length - 5;
  }
  return (JSON.stringify(item) ?? "null").length;
}

/** `JSON.stringify(items).length`, summed from the kept length of each element (see the module note for the exact rule). */
export function jsonListChars(items: readonly unknown[]): number {
  let chars = 2 + Math.max(0, items.length - 1);
  for (let i = 0; i < items.length; i += 1) chars += itemChars(items[i], i);
  return chars;
}

/**
 * `(JSON.stringify(value) ?? "").length` for any value: a list through {@link jsonListChars}, a plain object through its kept length,
 * anything else serialized as is.
 */
export function jsonChars(value: unknown): number {
  if (Array.isArray(value) && !hasToJSON(value)) return jsonListChars(value);
  if (typeof value === "object" && value !== null && !hasToJSON(value)) return Math.max(0, objectChars(value));
  return (JSON.stringify(value) ?? "").length;
}
