/**
 * Keyset pagination for a sweep that must cover a WHOLE set but may not read it in one unbounded
 * statement (O6, docs/specs/zero-cost-platform.md §0.3).
 *
 * `readPage(after, limit)` returns up to `limit` rows ordered by the key, strictly AFTER `after`
 * (`key > after`; `undefined` for the first page). The loop stops on the first short page, so a set
 * that fits one page costs exactly one statement, and every row is seen once however many pages it
 * takes. A page that does not advance the key stops the loop, so a misbehaving reader cannot spin.
 */
import { BATCH_SIZES } from './batchSizes';

export async function readAllKeysetPages<Row, Key extends string | number>(
  readPage: (after: Key | undefined, limit: number) => Promise<Row[]>,
  keyOf: (row: Row) => Key,
  pageSize: number = BATCH_SIZES.SWEEP_PAGE_ROWS,
): Promise<Row[]> {
  const all: Row[] = [];
  let after: Key | undefined;
  for (;;) {
    const page = await readPage(after, pageSize);
    all.push(...page);
    if (page.length < pageSize) return all;
    const last = keyOf(page[page.length - 1]!);
    if (after !== undefined && last <= after) return all;
    after = last;
  }
}
