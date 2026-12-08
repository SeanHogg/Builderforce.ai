/**
 * Memory store — the ONE place the coordinator's learned memories are read and written.
 *
 * Every handler (inspect, recall, reindex, forget, merge) goes through this, so the storage
 * layout is decided once. Before 2026-08-19 each handler did its own `storage.get(RECENT_KEY)` /
 * `slice(0, RECENT_MAX)`, which is why lifting the cap meant touching five call sites that had
 * to agree.
 */
import { backfillEntryProvenance } from '../../application/llm/evermindProvenance';
import {
  MEM_COUNT_KEY,
  MEM_PREFIX,
  RECENT_KEY,
  RECENT_PAGE_MAX,
  SCHEMA_KEY,
  memKey,
  type CoordSchema,
  type RecentEntry,
} from './evermindCoordinatorState';

/** Bump when the provenance backfill's inference rules change and rows must be rewalked. */
const PROVENANCE_SCHEMA_VERSION = 1;
/**
 * Memories rewritten by ONE pass of the provenance backfill.
 *
 * The walk is deliberately bounded rather than "fix everything on first touch": a
 * project that has been learning for months holds thousands of `mem:` rows, and
 * materialising all of them in a single DO invocation would blow the CPU budget of
 * whatever request happened to touch the DO first — turning a cosmetic backfill into
 * an outage on the console's own read path. Successive reads resume from the cursor
 * and converge; each pass costs one bounded `list` plus one batched `put`.
 */
const PROVENANCE_BATCH = 128;

export class EvermindMemoryStore {
  constructor(private readonly storage: DurableObjectStorage) {}

  /**
   * Fold the legacy single-value ring into per-memory keys, once.
   *
   * The old layout was one `recent` array under DO storage's 128 KiB per-value cap,
   * which is what forced RECENT_MAX = 24. Migrating lazily on first touch means no
   * live storage migration and no deploy ordering to get right: whichever handler
   * runs first pays it, every later call sees the key gone. Idempotent.
   */
  private async migrateLegacyRing(): Promise<void> {
    const legacy = await this.storage.get<RecentEntry[]>(RECENT_KEY);
    if (!legacy) return;
    if (legacy.length > 0) {
      const batch: Record<string, RecentEntry> = {};
      // A legacy entry written before ids were stamped falls back to `at`, matching
      // what getProjectEvermindActivity already does for the console. The derived id
      // is written INTO the entry as well as into its key — a memory whose id lives
      // only in the key cannot be targeted by /forget or highlighted on a recall.
      for (const e of legacy) {
        const id = typeof e.id === 'number' ? e.id : e.at;
        batch[memKey(id)] = { ...e, id };
      }
      await this.storage.put(batch);
    }
    await this.storage.delete(RECENT_KEY);
    await this.recountMemories();
  }

  /**
   * Backfill provenance onto LEGACY learned-memory rows, in bounded resumable passes.
   *
   * Rows merged before `distilled` / `skipReason` existed carry no provenance at all,
   * and a DO ring row is never rewritten — so every reader was left inferring, forever,
   * from the one thing a bare row can prove (text identical to the prompt = the echo a
   * failed teacher leaves behind). That inference is correct but invisible: a legacy
   * refine-mode row whose teacher silently failed reads as ordinary self-learning and
   * nothing distinguishes it from a row that genuinely had no teacher.
   *
   * This materialises the inference the READER already makes, using the SAME rules as
   * `evermindLearnedStatus` (brain-ui) so no row's verdict can change by being
   * migrated — the point is to stop guessing per read, not to re-grade history:
   *   - `kind: 'delta'`         → nothing to say (a delta has no text provenance).
   *   - already provenanced     → untouched (`distilled` set, or any `skipReason`).
   *   - text === prompt (echo)  → `{ distilled: false, skipReason: 'unknown' }` → fault.
   *   - anything else           → `{ distilled: false, skipReason: 'legacy' }`  → self.
   *
   * `legacy` rather than `not_pinned`: the row proves no teacher evidence either way,
   * and claiming a teacher was never pinned would be inventing a measurement.
   *
   * Versioned + idempotent (a stored schema marker runs it once per DO), safe on a cold
   * DO (an empty keyspace completes on the first pass), and bounded to
   * {@link PROVENANCE_BATCH} rows per pass so it can never exhaust the DO's CPU budget
   * on a long ring — successive reads resume from the stored cursor.
   */
  private async migrateMemoryProvenance(): Promise<void> {
    const schema = (await this.storage.get<CoordSchema>(SCHEMA_KEY)) ?? {};
    if (schema.provenance === PROVENANCE_SCHEMA_VERSION) return;

    const listOpts: DurableObjectListOptions = { prefix: MEM_PREFIX, reverse: true, limit: PROVENANCE_BATCH };
    // Newest-first with an EXCLUSIVE `end`, matching readMemoryPage's cursor semantics,
    // so a resumed walk continues strictly below where the last pass stopped.
    if (typeof schema.provenanceCursor === 'number') listOpts.end = memKey(schema.provenanceCursor);
    const page = await this.storage.list<RecentEntry>(listOpts);

    const batch: Record<string, RecentEntry> = {};
    let last: number | undefined;
    for (const entry of page.values()) {
      last = entry.id;
      const backfilled = backfillEntryProvenance(entry);
      if (backfilled) batch[memKey(entry.id)] = backfilled;
    }
    if (Object.keys(batch).length > 0) await this.storage.put(batch);

    // A short page is the end of the keyspace: mark the version applied and drop the
    // cursor, so every later read costs exactly one `get` of the marker.
    const done = page.size < PROVENANCE_BATCH || last === undefined;
    await this.storage.put(
      SCHEMA_KEY,
      done
        ? { ...schema, provenance: PROVENANCE_SCHEMA_VERSION, provenanceCursor: undefined } satisfies CoordSchema
        : { ...schema, provenanceCursor: last } satisfies CoordSchema,
    );
  }

  /** Both migrations, in the order that matters: the legacy ring fold is what CREATES the
   *  provenance-less `mem:` rows on a DO that predates the per-memory layout, so the
   *  backfill has to run after it, not beside it. Bounded + marker-gated, so this is one
   *  `get` once the walk has completed. */
  private async migrate(): Promise<void> {
    await this.migrateLegacyRing();
    await this.migrateMemoryProvenance();
  }

  /** Recompute and persist the memory count. Only called when the counter is absent
   *  or after a migration — the incremental paths maintain it. */
  private async recountMemories(): Promise<number> {
    const all = await this.storage.list<RecentEntry>({ prefix: MEM_PREFIX });
    await this.storage.put(MEM_COUNT_KEY, all.size);
    return all.size;
  }

  /** How many memories exist. Cheap: a single counter read, seeded on demand. */
  async countMemories(): Promise<number> {
    const n = await this.storage.get<number>(MEM_COUNT_KEY);
    return typeof n === 'number' ? n : this.recountMemories();
  }

  /**
   * Memories newest-first.
   *
   * `before` is an exclusive cursor (an id): the page continues strictly below it, so
   * a caller pages the whole history by feeding back the last id it saw. `limit`
   * bounds what is materialised — this never loads more than one page.
   */
  async readMemories(opts: { limit: number; before?: number } = { limit: RECENT_PAGE_MAX }): Promise<RecentEntry[]> {
    return (await this.readMemoryPage(opts)).entries;
  }

  /**
   * One page plus the answer to "is there another?".
   *
   * Reads limit + 1 and discards the extra, which is what makes the cursor exact: a
   * final page that happens to be exactly `limit` long is NOT reported as having more
   * (the caller would otherwise make one guaranteed-empty extra round trip, and a
   * cursor that lies about the end of the history is the kind of thing a paging
   * consumer builds a loop around).
   */
  async readMemoryPage(opts: { limit: number; before?: number }): Promise<{ entries: RecentEntry[]; hasMore: boolean }> {
    await this.migrate();
    const limit = Math.max(1, opts.limit);
    const listOpts: DurableObjectListOptions = {
      prefix: MEM_PREFIX,
      reverse: true,
      limit: limit + 1,
    };
    // In a reverse listing `end` is the EXCLUSIVE upper bound, so this yields the
    // memories strictly older than the cursor.
    if (typeof opts.before === 'number') listOpts.end = memKey(opts.before);
    const page = await this.storage.list<RecentEntry>(listOpts);
    const all = [...page.values()];
    return { entries: all.slice(0, limit), hasMore: all.length > limit };
  }

  /** One memory by id, or undefined. Goes through the same migrations as a page read
   *  so a status poll on a cold DO can never see a pre-migration shape. */
  async readMemory(id: number): Promise<RecentEntry | undefined> {
    await this.migrate();
    return this.storage.get<RecentEntry>(memKey(id));
  }

  /** Persist memories under their own keys, and keep the counter honest. No cap: what the
   *  model learned stays auditable for as long as it is in the weights. */
  async writeMemories(entries: RecentEntry[]): Promise<void> {
    if (entries.length === 0) return;
    await this.migrateLegacyRing();
    const existing = await this.countMemories();
    const batch: Record<string, RecentEntry> = {};
    let added = 0;
    for (const e of entries) {
      const key = memKey(e.id);
      // A re-merge of the same contribution id overwrites rather than double-counts.
      if (!(key in batch) && (await this.storage.get<RecentEntry>(key)) === undefined) added++;
      batch[key] = e;
    }
    await this.storage.put(batch);
    await this.storage.put(MEM_COUNT_KEY, existing + added);
  }

  /** Remove memories by id. Returns how many actually existed. */
  async deleteMemories(ids: number[]): Promise<number> {
    if (ids.length === 0) return 0;
    await this.migrateLegacyRing();
    const removed = await this.storage.delete(ids.map(memKey));
    const n = typeof removed === 'number' ? removed : 0;
    if (n > 0) await this.storage.put(MEM_COUNT_KEY, Math.max(0, (await this.countMemories()) - n));
    return n;
  }
}
