/**
 * In-memory fakes of the chunked-upload session port, and a harness wiring every chunked use
 * case to the shared modelArtifacts / training fakes.
 */
import { FakeArtifactRepository, FakeBlobStore, FakeMultipartStore, FakeSpanSink, steppingClock } from '../modelArtifactFakes.testUtil';
import { FakeTrainingJobs } from '../../training/trainingFakes.testUtil';
import { FakeDatasetBlobs, FakeDatasetRepository } from '../../dataset/datasetFakes.testUtil';
import type {
  ChunkedUploadDeps,
  NewUploadPartRecord,
  NewUploadSessionRecord,
  StaleUploadCutoffs,
  UploadPartRecord,
  UploadSessionRecord,
  UploadSessionRepository,
} from './uploadSessionPorts';

type StoredPart = NewUploadPartRecord & { createdAt: Date };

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
  /** As the SQL: the part lands only while the upload exists and no claim holds it. */
  async putPart(part: NewUploadPartRecord): Promise<boolean> {
    const row = this.rows.get(part.uploadId);
    if (!row || row.completingAt) return false;
    this.parts.set(`${part.uploadId}|${part.path}|${part.partNumber}`, { ...part, createdAt: this.now });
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
    if (row.completingAt && row.completingAt >= claimStaleBefore) return null;
    row.completingAt = now;
    this.claims.push({ id, at: now });
    return now;
  }
  /** Clears the claim only while it is still `claimedAt` (`WHERE completing_at = claimedAt`). */
  async releaseClaim(id: string, claimedAt: Date): Promise<void> {
    const row = this.rows.get(id);
    if (row?.completingAt && row.completingAt.getTime() === claimedAt.getTime()) row.completingAt = null;
  }
  failDelete: Error | null = null;
  async delete(id: string): Promise<void> {
    if (this.failDelete) throw this.failDelete;
    this.rows.delete(id);
    for (const key of [...this.parts.keys()]) if (key.startsWith(`${id}|`)) this.parts.delete(key);
  }
  async listStale(tenantId: number, cutoffs: StaleUploadCutoffs, limit: number): Promise<UploadSessionRecord[]> {
    const lastActivity = (r: UploadSessionRecord): Date => {
      const times = [...this.parts.values()].filter((p) => p.uploadId === r.id).map((p) => p.createdAt.getTime());
      return times.length > 0 ? new Date(Math.max(...times)) : r.createdAt;
    };
    return [...this.rows.values()]
      .filter((r) => r.tenantId === tenantId)
      .filter((r) => !r.completingAt || r.completingAt < cutoffs.claimStaleBefore)
      .filter((r) => lastActivity(r) < cutoffs.idleBefore)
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
