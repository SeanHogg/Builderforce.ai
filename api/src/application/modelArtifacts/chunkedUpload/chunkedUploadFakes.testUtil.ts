/**
 * In-memory fakes of the chunked-upload session port, and a harness wiring every chunked use
 * case to the shared modelArtifacts / training fakes.
 */
import { FakeArtifactRepository, FakeBlobStore, FakeMultipartStore, FakeSpanSink, steppingClock } from '../modelArtifactFakes.testUtil';
import { FakeTrainingJobs } from '../../training/trainingFakes.testUtil';
import { FakeDatasetBlobs, FakeDatasetRepository } from '../../dataset/datasetFakes.testUtil';
import type { ArtifactRecord, NewArtifactRecord } from '../artifactRepository';
import { UPLOAD_RETIRED_AT, isRetired } from './chunkedUploadPolicy';
import type {
  ChunkedUploadDeps,
  NewUploadPartRecord,
  PartWriter,
  NewUploadSessionRecord,
  StaleUploadCutoffs,
  UploadPartRecord,
  UploadSessionRecord,
  UploadSessionRepository,
} from './uploadSessionPorts';

type StoredPart = NewUploadPartRecord & { createdAt: Date };

/** The SQL's ONE "no live claim" predicate: unclaimed, or claimed before `claimStaleBefore`. */
const claimFree = (row: UploadSessionRecord, claimStaleBefore: Date): boolean => !row.completingAt || row.completingAt < claimStaleBefore;

/** The db repository's rules over maps: the claim lives on the row (`completingAt`), as in SQL. */
export class FakeUploadSessions implements UploadSessionRepository {
  readonly rows = new Map<string, UploadSessionRecord>();
  readonly parts = new Map<string, StoredPart>();
  createdAt = new Date('2026-12-24T00:00:00Z');
  /** The time a claim or a part is stamped with (the database's now()). */
  now = new Date('2026-12-24T01:00:00Z');
  /** Every `readHeader` call, in order (headers are read one file at a time). */
  readonly headerReads: string[] = [];
  failListParts: Error | null = null;

  async insert(record: NewUploadSessionRecord): Promise<void> {
    this.rows.set(record.id, { ...record, createdAt: this.createdAt, completingAt: null });
  }
  async findForTenant(tenantId: number, id: string): Promise<UploadSessionRecord | null> {
    const row = this.rows.get(id);
    return row && row.tenantId === tenantId ? { ...row } : null;
  }
  private readonly writers = new Map<string, PartWriter & { at: Date }>();
  private slot(w: PartWriter) { return [w.uploadId, w.path, w.partNumber].join('|'); }
  /** The writer now holding each reserved slot. */
  reservedBy(): string[] { return [...this.writers.values()].map((w) => w.writerId); }
  /** As the SQL: a slot another writer holds is refused until that reservation is older than `staleBefore`. */
  async reservePart(w: PartWriter, staleBefore: Date): Promise<boolean> {
    const row = this.rows.get(w.uploadId);
    const key = this.slot(w);
    const held = this.writers.get(key);
    if (!row || row.tenantId !== w.tenantId || !claimFree(row, staleBefore) || (held && held.at >= staleBefore)) return false;
    this.writers.set(key, { ...w, at: this.now });
    this.lastPartAt.set(w.uploadId, this.now);
    this.parts.delete(key);
    return true;
  }
  /** As the SQL: only the slot's current writer, with no live claim on the upload, holds it anew from now. */
  async renewPart(w: PartWriter, claimStaleBefore: Date): Promise<boolean> {
    const row = this.rows.get(w.uploadId);
    const held = this.writers.get(this.slot(w));
    if (!row || row.tenantId !== w.tenantId || !claimFree(row, claimStaleBefore) || held?.writerId !== w.writerId) return false;
    held.at = this.now;
    return true;
  }
  async abandonPart(w: PartWriter): Promise<void> {
    const key = this.slot(w);
    if (this.writers.get(key)?.writerId === w.writerId) this.writers.delete(key);
  }
  /** As the SQL: the part lands only while the upload exists and no LIVE claim holds it. */
  async putPart(part: NewUploadPartRecord & PartWriter, claimStaleBefore: Date): Promise<boolean> {
    const row = this.rows.get(part.uploadId);
    if (!row || row.tenantId !== part.tenantId || !claimFree(row, claimStaleBefore) || this.writers.get(this.slot(part))?.writerId !== part.writerId) return false;
    this.writers.delete(this.slot(part));
    this.parts.set(`${part.uploadId}|${part.path}|${part.partNumber}`, { ...part, createdAt: this.now });
    // The SAME step stamps the session row (`last_part_at`), as the SQL's one statement does.
    this.lastPartAt.set(part.uploadId, this.now);
    return true;
  }
  async listParts(uploadId: string): Promise<UploadPartRecord[]> {
    if (this.failListParts) throw this.failListParts;
    return [...this.parts.values()]
      .filter((p) => p.uploadId === uploadId)
      .map(({ uploadId: u, path, partNumber, etag, sha256, bytes }) => ({ uploadId: u, path, partNumber, etag, sha256, bytes }));
  }
  async readHeader(uploadId: string, path: string): Promise<Uint8Array | null> {
    this.headerReads.push(path);
    return this.parts.get(`${uploadId}|${path}|1`)?.header ?? null;
  }
  /** True while the upload's `completing_at` is set. */
  isClaimed(id: string): boolean {
    return !!this.rows.get(id)?.completingAt;
  }
  /** Every claim taken, as (id, stamp): the stamp is the caller's injected `now`, as in SQL. */
  readonly claims: Array<{ id: string; at: Date }> = [];
  async claimComplete(tenantId: number, id: string, claimStaleBefore: Date, now: Date): Promise<Date | null> {
    const row = this.rows.get(id);
    if (!row || row.tenantId !== tenantId) return null;
    if (!claimFree(row, claimStaleBefore)) return null;
    row.completingAt = now;
    this.claims.push({ id, at: now });
    return now;
  }
  /** As the SQL: the claim, only while the upload is still idle (judged in the same step). */
  async claimStale(tenantId: number, id: string, cutoffs: StaleUploadCutoffs, now: Date): Promise<Date | null> {
    const row = this.rows.get(id);
    if (!row || this.lastActivity(row) >= cutoffs.idleBefore) return null;
    return this.claimComplete(tenantId, id, cutoffs.claimStaleBefore, now);
  }
  /** The session row's `last_part_at`, stamped by every part that lands. */
  readonly lastPartAt = new Map<string, Date>();
  /** As the SQL: `coalesce(last_part_at, created_at)` on the session row. */
  private lastActivity(r: UploadSessionRecord): Date {
    return this.lastPartAt.get(r.id) ?? r.createdAt;
  }
  /** Clears the claim only while it is still `claimedAt` (`WHERE completing_at = claimedAt`). */
  async releaseClaim(id: string, claimedAt: Date): Promise<void> {
    const row = this.rows.get(id);
    if (row?.completingAt && row.completingAt.getTime() === claimedAt.getTime()) row.completingAt = null;
  }
  /** As the SQL: the caller's claim is still the row's (`completing_at = claimedAt`). */
  async holdsClaim(id: string, claimedAt: Date): Promise<boolean> {
    return this.rows.get(id)?.completingAt?.getTime() === claimedAt.getTime();
  }
  /** Where `registerArtifact` inserts: the harness's repository (one database, as in SQL). */
  artifacts = new FakeArtifactRepository();
  /** As the SQL: the row is inserted and the session consumed together, only under `claimedAt`. */
  async registerArtifact(id: string, claimedAt: Date, record: NewArtifactRecord): Promise<ArtifactRecord | null> {
    if (!(await this.holdsClaim(id, claimedAt))) return null;
    const artifact = await this.artifacts.insert(record);
    this.remove(id);
    return artifact;
  }
  /** As the SQL: the claim becomes the retired one, only while it is still `claimedAt`. */
  async retire(id: string, claimedAt: Date, r2Prefix: string, tenantId: number): Promise<{ registered: boolean } | null> {
    if (!(await this.holdsClaim(id, claimedAt))) return null;
    this.rows.get(id)!.completingAt = UPLOAD_RETIRED_AT;
    return { registered: !!(await this.artifacts.findByPrefix(tenantId, r2Prefix)) };
  }
  private remove(id: string): void {
    this.rows.delete(id);
    this.lastPartAt.delete(id);
    for (const key of [...this.parts.keys()]) if (key.startsWith(`${id}|`)) this.parts.delete(key);
  }
  failDelete: Error | null = null;
  /** As the SQL: removes the session only while `claimedAt` is still its claim. */
  async delete(id: string, claimedAt: Date): Promise<boolean> {
    if (this.failDelete) throw this.failDelete;
    if (!(await this.holdsClaim(id, claimedAt))) return false;
    this.remove(id);
    return true;
  }
  async listStale(tenantId: number, cutoffs: StaleUploadCutoffs, limit: number): Promise<UploadSessionRecord[]> {
    return [...this.rows.values()]
      .filter((r) => r.tenantId === tenantId)
      .filter((r) => claimFree(r, cutoffs.claimStaleBefore) || isRetired(r))
      .filter((r) => this.lastActivity(r) < cutoffs.idleBefore)
      .slice(0, limit);
  }
}

/** A part as the route hands it to `uploadPart`: the bytes as a stream, and their declared length. */
export function partBody(bytes: Uint8Array, declared = bytes.byteLength): { body: ReadableStream<Uint8Array>; bytes: number } {
  return { body: new Blob([bytes]).stream(), bytes: declared };
}

/** Every chunked use case over fakes; ids are `id-1`, `id-2`, ... (the artifact id is minted first). */
export function chunkedHarness(now = new Date('2026-12-24T01:00:00Z')) {
  const repo = new FakeArtifactRepository();
  const blobs = new FakeBlobStore();
  const multipart = new FakeMultipartStore(blobs);
  const sessions = new FakeUploadSessions();
  sessions.now = now;
  sessions.artifacts = repo;
  const spans = new FakeSpanSink();
  const jobs = new FakeTrainingJobs();
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  let n = 0;
  const deps: ChunkedUploadDeps = {
    sessions,
    multipart,
    store: { repo, blobs, spans, clock: steppingClock() },
    jobArtifacts: { jobs, datasets: { datasets, blobs: new FakeDatasetBlobs() } },
    newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    now: () => now,
  };
  return { deps, repo, blobs, multipart, sessions, spans, jobs };
}
