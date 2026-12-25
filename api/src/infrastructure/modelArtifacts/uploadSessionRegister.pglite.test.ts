/**
 * How a chunked upload ENDS, over REAL Postgres (PGlite): the one statement that consumes the session
 * and inserts the `model_artifacts` row, the fenced retirement that must precede any object delete,
 * and the use cases on top of both. The R2 side is the shared fake. Either the artifact exists with
 * all its files, or there is no artifact and no file; a cut-off removal is finished by the sweep.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../database/connection';
import { pgErrorOf } from '../database/uniqueViolation';
import type { NewArtifactRecord } from '../../application/modelArtifacts/artifactRepository';
import { evermindBytes, jsonBytes } from '../../application/modelArtifacts/modelArtifactFakes.testUtil';
import { abortUpload, sweepStaleUploads } from '../../application/modelArtifacts/chunkedUpload/abortUpload';
import { STALE_UPLOAD_MS, UPLOAD_RETIRED_AT } from '../../application/modelArtifacts/chunkedUpload/chunkedUploadPolicy';
import { completeUpload } from '../../application/modelArtifacts/chunkedUpload/completeUpload';
import { ownModelDatabase, uploadedOver } from './ownModelDatabase.testUtil';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

/** A's clock; B comes an hour later, when A's claim is stale. */
const NOW = new Date();
const LATER = new Date(NOW.getTime() + 60 * 60 * 1000);
const FILES = [{ path: 'model.evermind', data: evermindBytes() }, { path: 'tokenizer.json', data: jsonBytes({ vocab: {}, merges: [] }) }];

let pg: PGlite;
let db: Db;

beforeAll(async () => {
  ({ pg, db } = await ownModelDatabase());
});
afterAll(() => pg.close());
beforeEach(() => pg.exec('DELETE FROM model_artifact_uploads; DELETE FROM model_artifacts;'));

const uploaded = () => uploadedOver(db, NOW, 'evermind', FILES);
type Upload = Awaited<ReturnType<typeof uploaded>>;

const count = async (table: string) => (await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;
const state = async (u: Upload) => ({ artifacts: await count('model_artifacts'), sessions: await count('model_artifact_uploads'), objects: [...u.blobs.objects.keys()].sort() });
const NOTHING = { artifacts: 0, sessions: 0, objects: [] };

/** Run `then` once, right after R2 finished the `nth` file (1-based). */
function afterFile(u: Upload, nth: number, then: () => Promise<void>) {
  const complete = u.multipart.complete.bind(u.multipart);
  let calls = 0;
  u.multipart.complete = async (...args) => {
    await complete(...args);
    if (++calls === nth) await then();
  };
}

const record = (u: Upload, over: Partial<NewArtifactRecord> = {}): NewArtifactRecord => ({
  id: u.opened.artifactId, tenantId: 7, format: 'evermind', architecture: null, baseArtifactId: null, baseHfRepo: 'org/base', baseRevision: null,
  baseFingerprint: null, adapterOf: null, r2Prefix: `models/7/${u.opened.artifactId}`, license: null, sourceJobId: null, sourceDatasetId: null,
  datasetDigest: null, traceId: 'c'.repeat(32), createdBy: null,
  manifest: { id: u.opened.artifactId, tenantId: 7, format: 'evermind', architecture: '', files: [{ path: 'model.evermind', sha256: 'a'.repeat(64), bytes: 8 }], license: '', provenance: {} },
  ...over,
});

describe('registerArtifact: the insert consumes the session under the caller\'s claim (SQL)', () => {
  it('regression: inserts the same row a plain insert does, and the session and its parts are gone', async () => {
    const u = await uploaded();
    const claim = (await u.sessions.claimComplete(7, u.ask.uploadId, LATER, NOW))!;
    const registered = (await u.sessions.registerArtifact(u.ask.uploadId, claim, record(u)))!;
    expect(await u.deps.store.repo.findById(7, u.opened.artifactId)).toEqual(registered);
    expect(await count('model_artifact_uploads') + await count('model_artifact_upload_parts')).toBe(0);

    await pg.exec('DELETE FROM model_artifacts');
    const { createdAt: _a, ...plain } = await u.deps.store.repo.insert(record(u));
    const { createdAt, ...fenced } = registered;
    expect(fenced).toEqual(plain);
    expect(Math.abs(createdAt.getTime() - Date.now())).toBeLessThan(60_000);
  });

  it('regression: the insert is refused after a retake, after a retirement, after a drop, and for another tenant', async () => {
    const u = await uploaded();
    const id = u.ask.uploadId;
    const first = (await u.sessions.claimComplete(7, id, NOW, NOW))!;
    const second = (await u.sessions.claimComplete(7, id, LATER, LATER))!;
    expect(await u.sessions.registerArtifact(id, first, record(u))).toBeNull();
    expect(await u.sessions.registerArtifact(id, second, record(u, { tenantId: 8 }))).toBeNull();
    expect(await count('model_artifact_uploads')).toBe(1);

    expect(await u.sessions.retire(id, second, record(u).r2Prefix, 7)).toEqual({ registered: false });
    expect(await u.sessions.registerArtifact(id, second, record(u))).toBeNull();
    // Nobody can claim a retired upload again, however late.
    expect(await u.sessions.claimComplete(7, id, new Date('2100-01-01T00:00:00Z'), LATER)).toBeNull();
    expect(await u.sessions.delete(id, UPLOAD_RETIRED_AT, 7)).toBe(true);
    expect(await u.sessions.registerArtifact(id, second, record(u))).toBeNull();
    expect(await count('model_artifacts')).toBe(0);
  });

  it('regression: an insert the database refuses leaves the session and its claim in place', async () => {
    const u = await uploaded();
    const claim = (await u.sessions.claimComplete(7, u.ask.uploadId, LATER, NOW))!;
    // Over the column's length: refused, never cut short.
    await expect(u.sessions.registerArtifact(u.ask.uploadId, claim, record(u, { traceId: 'c'.repeat(33) }))).rejects.toThrow();
    expect(await u.sessions.holdsClaim(u.ask.uploadId, claim, 7)).toBe(true);
    expect(await count('model_artifacts')).toBe(0);
  });
});

describe('a chunked upload ends as an artifact with its files, or as nothing', () => {
  it('a normal complete registers, keeps every file and ends the session in the insert alone', async () => {
    const u = await uploaded();
    const ending = [vi.spyOn(u.sessions, 'retire'), vi.spyOn(u.sessions, 'delete'), vi.spyOn(u.sessions, 'releaseClaim'), vi.spyOn(u.blobs, 'delete')];
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: true, artifact: { id: u.opened.artifactId } });
    expect(await state(u)).toEqual({ artifacts: 1, sessions: 0, objects: [...u.keys].sort() });
    for (const call of ending) expect(call).not.toHaveBeenCalled();
    // A second complete finds no session, and the artifact keeps its files.
    expect(await completeUpload({ ...u.deps, now: () => LATER }, u.ask)).toMatchObject({ ok: false, code: 'upload_not_found' });
    expect(await state(u)).toEqual({ artifacts: 1, sessions: 0, objects: [...u.keys].sort() });
  });

  it.each([1, 2])('regression: A stalls after finishing file %i, B retakes the claim, fails and removes the files; A then registers nothing', async (nth) => {
    const u = await uploaded();
    let b: unknown;
    afterFile(u, nth, async () => { b = await completeUpload({ ...u.deps, now: () => LATER }, u.ask); });
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(b).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(await state(u)).toEqual(NOTHING);
    expect(u.multipart.open.size).toBe(0);
  });

  it('regression: a complete whose claim was retaken before its insert deletes no file; the new holder ends the upload', async () => {
    const u = await uploaded();
    const remove = vi.spyOn(u.blobs, 'delete');
    afterFile(u, 2, async () => { await u.sessions.claimComplete(7, u.ask.uploadId, LATER, LATER); });
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(remove).not.toHaveBeenCalled();
    expect(await state(u)).toEqual({ artifacts: 0, sessions: 1, objects: [...u.keys].sort() });

    const evenLater = new Date(LATER.getTime() + 60 * 60 * 1000);
    expect(await abortUpload({ ...u.deps, now: () => evenLater }, u.ask)).toEqual({ ok: true });
    expect(await state(u)).toEqual(NOTHING);
  });

  it.each([1, 2])('regression: R2 finishing file %i while its complete answers an error leaves no orphan, and the objects go only after the session is retired', async (nth) => {
    const u = await uploaded();
    const retire = vi.spyOn(u.sessions, 'retire');
    const remove = vi.spyOn(u.blobs, 'delete');
    afterFile(u, nth, async () => { throw new Error('r2: internal error'); });
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(await state(u)).toEqual(NOTHING);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove.mock.invocationCallOrder[0]!).toBeGreaterThan(retire.mock.invocationCallOrder[0]!);
  });

  it('regression: a removal that did not finish keeps the retired session, which reads as absent until the sweep finishes it', async () => {
    const u = await uploaded();
    afterFile(u, 1, async () => { throw new Error('r2: internal error'); });
    vi.spyOn(u.blobs, 'delete').mockRejectedValueOnce(new Error('r2 down'));
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(await state(u)).toEqual({ artifacts: 0, sessions: 1, objects: [u.keys[0]] });
    expect(await completeUpload({ ...u.deps, now: () => LATER }, u.ask)).toMatchObject({ ok: false, code: 'upload_not_found' });

    const nextDay = new Date(NOW.getTime() + STALE_UPLOAD_MS + 60 * 60 * 1000);
    expect(await sweepStaleUploads({ ...u.deps, now: () => nextDay }, 7)).toBe(1);
    expect(await state(u)).toEqual(NOTHING);
  });

  it('regression: a complete that crashed after finishing its files is swept with them', async () => {
    const u = await uploaded();
    await u.sessions.claimComplete(7, u.ask.uploadId, LATER, NOW);
    for (const f of u.opened.files) await u.multipart.complete(f.key, f.multipartUploadId, [{ partNumber: 1, etag: `etag-${f.multipartUploadId}-1` }]);
    const nextDay = new Date(NOW.getTime() + STALE_UPLOAD_MS + 60 * 60 * 1000);
    expect(await sweepStaleUploads({ ...u.deps, now: () => nextDay }, 7)).toBe(1);
    expect(await state(u)).toEqual(NOTHING);
  });

  it('regression: an insert that committed but answered an error is found by its prefix, and the complete succeeds with it', async () => {
    const u = await uploaded();
    const register = u.sessions.registerArtifact.bind(u.sessions);
    u.sessions.registerArtifact = async (...args) => { await register(...args); throw new Error('connection lost'); };
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: true, artifact: { id: u.opened.artifactId, r2Prefix: `models/7/${u.opened.artifactId}` } });
    expect(await state(u)).toEqual({ artifacts: 1, sessions: 0, objects: [...u.keys].sort() });
  });

  it('regression: an insert whose answer AND lookup were lost still keeps the artifact and its files', async () => {
    const u = await uploaded();
    const register = u.sessions.registerArtifact.bind(u.sessions);
    u.sessions.registerArtifact = async (...args) => { await register(...args); throw new Error('connection lost'); };
    vi.spyOn(u.deps.store.repo, 'findByPrefix').mockRejectedValue(new Error('connection lost'));
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(await state(u)).toEqual({ artifacts: 1, sessions: 0, objects: [...u.keys].sort() });
  });

  it('control: an insert the database refuses leaves no artifact, no session and no file', async () => {
    const u = await uploaded();
    const register = u.sessions.registerArtifact.bind(u.sessions);
    // No such user: the foreign key refuses the row, and the statement's delete of the session with it.
    let refusal: unknown;
    u.sessions.registerArtifact = (id, claimedAt, row) => register(id, claimedAt, { ...row, createdBy: 'nobody' }).catch((err: unknown) => { refusal = err; throw err; });
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(pgErrorOf(refusal)?.code).toBe('23503');
    expect(await state(u)).toEqual(NOTHING);
  });

  it('control: an insert that lands after its upload was dropped registers nothing', async () => {
    const u = await uploaded();
    const register = u.sessions.registerArtifact.bind(u.sessions);
    let land: () => Promise<unknown> = async () => 'never sent';
    u.sessions.registerArtifact = async (...args) => { land = () => register(...args); throw new Error('fetch failed'); };
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(await state(u)).toEqual(NOTHING);
    expect(await land()).toBeNull();
    expect(await state(u)).toEqual(NOTHING);
  });

  it('the lookup is paid only when the insert did not answer an artifact', async () => {
    const u = await uploaded();
    const lookup = vi.spyOn(u.deps.store.repo, 'findByPrefix');
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: true });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('regression: a session left behind by a registration made in two steps is dropped without its artifact\'s files', async () => {
    const u = await uploaded();
    for (const f of u.opened.files) await u.multipart.complete(f.key, f.multipartUploadId, [{ partNumber: 1, etag: `etag-${f.multipartUploadId}-1` }]);
    await u.deps.store.repo.insert(record(u));
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(await state(u)).toEqual({ artifacts: 1, sessions: 0, objects: [...u.keys].sort() });
  });
});
