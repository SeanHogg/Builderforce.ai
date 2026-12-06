/**
 * An in-memory `BriefStagingRepository` for the staged-pipeline tests, sharing its item list with a
 * `FakeBriefRepo` (the staging port reads and re-scores the same library rows the main port writes). It honours the
 * port's contract: one pair per (item, source), a repeat sighting changes nothing, only a NEW pair on an item inside
 * the issue window lifts novelty (capped at 5) and score.
 */
import type { BriefStagingRepository, Candidate, RecentItemRef, SourceRunRecord } from './briefPorts';
import type { FakeBriefRepo } from './briefRepoFake.testUtil';

export class FakeStagingRepo implements BriefStagingRepository {
  candidates: Candidate[] = [];
  runs: SourceRunRecord[] = [];
  /** Every `corroborate` call, as the pairs it was given. */
  corroborateCalls: Array<Array<{ itemId: string; sourceKey: string }>> = [];
  upsertCalls = 0;

  constructor(private readonly library: FakeBriefRepo) {}

  async sourceRunsForDate(date: string): Promise<SourceRunRecord[]> {
    return this.runs.filter((run) => run.runDate === date);
  }

  async recordSourceRuns(runs: SourceRunRecord[]): Promise<void> {
    for (const run of runs) {
      this.runs = this.runs.filter((existing) => !(existing.sourceKey === run.sourceKey && existing.runDate === run.runDate));
      this.runs.push(run);
    }
  }

  async upsertCandidates(candidates: Candidate[], _at?: Date): Promise<number> {
    this.upsertCalls += 1;
    let written = 0;
    for (const candidate of candidates) {
      const existing = this.candidates.find((pending) => pending.fingerprint === candidate.fingerprint);
      if (existing) {
        const merged = new Set([...(existing.alsoFrom ?? []), ...(candidate.alsoFrom ?? []), candidate.sourceKey]);
        merged.delete(existing.sourceKey);
        existing.alsoFrom = [...merged].sort();
        continue;
      }
      this.candidates.push({ ...candidate });
      written += 1;
    }
    return written;
  }

  async pendingCandidates(limit: number): Promise<Candidate[]> {
    return this.candidates.slice(0, limit);
  }

  async deleteCandidates(fingerprints: string[]): Promise<void> {
    const drop = new Set(fingerprints);
    this.candidates = this.candidates.filter((candidate) => !drop.has(candidate.fingerprint));
  }

  async recentItems(since: Date, limit: number): Promise<RecentItemRef[]> {
    return this.library.items
      .filter((item) => Date.parse(item.discoveredAt) >= since.getTime())
      .slice(0, limit)
      .map((item) => ({ id: item.id, sourceKey: item.sourceKey, title: item.title }));
  }

  async itemsByFingerprint(fingerprints: string[]): Promise<Array<{ id: string; fingerprint: string; sourceKey: string }>> {
    const wanted = new Set(fingerprints);
    return this.library.items
      .filter((item) => wanted.has(item.fingerprint))
      .map((item) => ({ id: item.id, fingerprint: item.fingerprint, sourceKey: item.sourceKey }));
  }

  async corroborate(
    pairs: ReadonlyArray<{ itemId: string; sourceKey: string }>,
    since: Date,
  ): Promise<{ added: number; rescored: number }> {
    this.corroborateCalls.push([...pairs]);
    const fresh = new Map<string, number>();
    for (const pair of pairs) {
      const sources = this.library.itemSources.get(pair.itemId);
      if (!sources || sources.has(pair.sourceKey)) continue;
      sources.add(pair.sourceKey);
      fresh.set(pair.itemId, (fresh.get(pair.itemId) ?? 0) + 1);
    }
    let rescored = 0;
    for (const [itemId, count] of fresh) {
      const item = this.library.items.find((candidate) => candidate.id === itemId);
      if (!item) continue;
      item.corroborations = (this.library.itemSources.get(itemId)?.size ?? 1) - 1;
      if (Date.parse(item.discoveredAt) < since.getTime()) continue;
      const novelty = Math.min(5, item.novelty + count);
      item.score += novelty - item.novelty;
      item.novelty = novelty;
      rescored += 1;
    }
    return { added: [...fresh.values()].reduce((total, n) => total + n, 0), rescored };
  }
}
