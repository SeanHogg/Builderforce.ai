/**
 * rowMemo - ONE memo of a value derived from an object's own fields, kept while each field the value was derived from holds the same
 * value.
 *
 * A transcript row's token count, its packer row and its wire row are rebuilt from a handful of its fields every turn, though a
 * row rarely changes between turns. `rowMemo(same, compute)` keeps `compute(row)` with a shallow copy of the row as it was, and asks
 * `same(row, kept)` on every later call: the caller names the fields its value reads (`row.content === kept.content && ...`), so a
 * row whose `content` was reassigned (`rewriteRow`) or whose `toolCalls` / `parts` array was REPLACED is computed again, never read
 * stale.
 *
 * Why the caller writes the compare: a hit is the hot path (every row, every turn), and named property loads in the caller's own
 * function are what V8 inlines. A generic loop over a key list (`row[fields[i]]`) measured about 3.5x slower per hit, and building a
 * comparator at runtime (`new Function`) is refused in the Worker. A hit allocates nothing; a miss copies the row once.
 *
 * What it relies on is the transcript's no-mutation contract (`RunMessage`, `contractModel.ts`): the objects a field holds (a
 * tool-call list, a parts list, a schema) are never edited in place; a change replaces the object. An in-place edit of one is not
 * seen. Bounded: the memo is a WeakMap keyed on the row, so an entry lives only as long as its row does.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

interface Kept<R, V> {
  kept: R;
  value: V;
}

/**
 * `compute(row)`, kept per row while `same(row, kept)` holds (`kept` is the row's shallow copy from when the value was computed:
 * compare exactly the fields `compute` reads, by `===`). One memo per call.
 */
export function rowMemo<R extends object, V>(same: (row: R, kept: Readonly<R>) => boolean, compute: (row: R) => V): (row: R) => V {
  const memo = new WeakMap<R, Kept<R, V>>();
  return (row) => {
    const seen = memo.get(row);
    if (seen && same(row, seen.kept)) return seen.value;
    const value = compute(row);
    memo.set(row, { kept: { ...row }, value });
    return value;
  };
}
