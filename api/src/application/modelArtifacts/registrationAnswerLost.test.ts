/**
 * What happens AFTER an artifact's row is committed may fail, but it never costs the artifact its files,
 * and the caller still learns it was registered: a cache that cannot be bumped is reported by both upload
 * doors, and an upload whose insert answered an error finds the artifact it registered, so a job's
 * upload still names the job's output. Files go only when the database refused the row: finding none
 * does not prove there will be none.
 */
import { DrizzleQueryError } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableError } from '../../domain/shared/errors';
import type { CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { DATABASE_UNAVAILABLE_CODE, isDatabaseUnavailable } from '../../infrastructure/database/neonAvailability';
import { projectEvermindRef } from '../llm/projectEvermind/head';
import { RegistrationRejectedError } from './artifactRegistration';
import { registerExistingArtifact } from './registerExistingArtifact';
import { FakeArtifactRepository, FakeBlobStore, FakeSpanSink, evermindBytes, ggufBytes, safetensorsBytes } from './modelArtifactFakes.testUtil';
import { chunkedHarness, partBody } from './chunkedUpload/chunkedUploadFakes.testUtil';
import { completeUpload } from './chunkedUpload/completeUpload';
import { initUpload } from './chunkedUpload/initUpload';
import { uploadPart } from './chunkedUpload/uploadPart';
import { storeArtifact } from './storeArtifact';

const reported = vi.hoisted(() => [] as unknown[]);
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: (err: unknown, details: { operation?: unknown }) => {
    lastReport = { err, details };
    reports.push(lastReport);
    reported.push(details.operation);
  },
}));
let lastReport: { err: unknown; details: unknown } | undefined;
const reports: Array<{ err: unknown; details: unknown }> = [];
beforeEach(() => {
  lastReport = undefined;
  reports.length = 0;
  reported.length = 0;
  cacheFailures = 0;
});

/** A cache whose every use throws, counted. (Its report goes through the cache module, which the test setup loads before the mock above.) */
let cacheFailures = 0;
const BROKEN_CACHE = { get AUTH_CACHE_KV(): never { cacheFailures += 1; throw new Error('kv binding failed'); } } as unknown as CacheEnv;
const JOB = { tenantId: 7, jobId: 'job-1' };

/** A driver error as it reaches the app: wrapped by drizzle, whose message is the SQL and its parameters. */
function refusedBy(code: string, message: string) {
  return new DrizzleQueryError('insert into "model_artifacts"', ['user-9', '{"files":[]}'], Object.assign(new Error(message), { code }));
}

/** A job's safetensors upload with its one part sent. */
async function jobUpload(h: ReturnType<typeof chunkedHarness>) {
  h.jobs.seed({ executor: 'notebook', method: 'cpt', baseModel: 'Qwen/Qwen3-0.6B', outputFormat: 'safetensors', status: 'running' });
  const weights = safetensorsBytes();
  const opened = await initUpload(h.deps, { ...JOB, createdBy: null, format: 'safetensors', files: [{ path: 'model.safetensors', bytes: weights.byteLength }] });
  if (!opened.ok) throw new Error(opened.reason);
  expect(await uploadPart(h.deps, { ...JOB, uploadId: opened.uploadId, path: 'model.safetensors', partNumber: 1, ...partBody(weights) })).toMatchObject({ ok: true });
  return opened;
}

describe('an artifact whose row is committed', () => {
  it('regression: a small upload keeps its files when the cache cannot be bumped', async () => {
    const deps = { repo: new FakeArtifactRepository(), blobs: new FakeBlobStore(), cache: BROKEN_CACHE };
    expect(await storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] })).toMatchObject({ ok: true });
    expect([deps.repo.rows.size, deps.blobs.objects.size]).toEqual([1, 1]);
    expect(cacheFailures).toBeGreaterThan(0);
  });

  it('regression: a chunked complete succeeds when the cache cannot be bumped', async () => {
    const h = chunkedHarness();
    const opened = await jobUpload(h);
    h.deps.store.cache = BROKEN_CACHE;
    expect(await completeUpload(h.deps, { ...JOB, uploadId: opened.uploadId })).toMatchObject({ ok: true, artifact: { id: opened.artifactId } });
    expect(h.jobs.rows.get('job-1')?.outputArtifactId).toBe(opened.artifactId);
    expect(h.blobs.objects.size).toBe(1);
    expect(cacheFailures).toBeGreaterThan(0);
  });

  it('regression: a job\'s complete whose insert committed but answered an error succeeds, names the job\'s output and records no failure span', async () => {
    const h = chunkedHarness();
    const opened = await jobUpload(h);
    const register = h.sessions.registerArtifact.bind(h.sessions);
    h.sessions.registerArtifact = async (...args) => { await register(...args); throw new Error('connection lost'); };
    expect(await completeUpload(h.deps, { ...JOB, uploadId: opened.uploadId })).toMatchObject({ ok: true, artifact: { id: opened.artifactId } });
    expect(h.jobs.rows.get('job-1')?.outputArtifactId).toBe(opened.artifactId);
    expect([h.repo.rows.size, h.blobs.objects.size, h.sessions.rows.size]).toEqual([1, 1, 0]);
    expect(h.spans.spans.map((s) => s.span.error).filter(Boolean)).toEqual([]);
    expect(reported).toEqual(['registerAnswerLost']);
  });

  it('regression: a chunked complete answered "no row" because an earlier send registered it succeeds, and warns of nothing', async () => {
    const h = chunkedHarness();
    const opened = await jobUpload(h);
    const register = h.sessions.registerArtifact.bind(h.sessions);
    // The first send commits and consumes the session; the second finds no claim.
    h.sessions.registerArtifact = async (...args) => { await register(...args); return register(...args); };
    expect(await completeUpload(h.deps, { ...JOB, uploadId: opened.uploadId })).toMatchObject({ ok: true, artifact: { id: opened.artifactId } });
    expect([h.repo.rows.size, h.blobs.objects.size, h.sessions.rows.size]).toEqual([1, 1, 0]);
    expect(reported).toEqual([]);
  });

  it('control: a chunked complete answered "no row" with no artifact was taken over, and says so', async () => {
    const h = chunkedHarness();
    const opened = await jobUpload(h);
    h.sessions.registerArtifact = async () => null;
    expect(await completeUpload(h.deps, { ...JOB, uploadId: opened.uploadId })).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(reported).toEqual(['store']);
    expect((lastReport?.err as Error).message).toContain('taken over');
  });
});

describe('a small upload whose insert answers an error', () => {
  const INPUT = { tenantId: 7, format: 'gguf' as const, files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] };
  function smallUpload() {
    return { repo: new FakeArtifactRepository(), blobs: new FakeBlobStore(), spans: new FakeSpanSink(), newId: () => 'art-1' };
  }
  /** The insert commits, then its answer is lost. */
  function loseAnswer(repo: FakeArtifactRepository) {
    const insert = repo.insert.bind(repo);
    repo.insert = async (record) => { await insert(record); throw new Error('connection lost'); };
  }

  it('regression: the row is found: the upload succeeds and its files stay', async () => {
    const deps = smallUpload();
    loseAnswer(deps.repo);
    expect(await storeArtifact(deps, INPUT)).toMatchObject({ ok: true, artifact: { id: 'art-1' } });
    expect([deps.repo.rows.size, [...deps.blobs.objects.keys()]]).toEqual([1, ['models/7/art-1/model.gguf']]);
    expect(deps.spans.spans.map((s) => s.span.error).filter(Boolean)).toEqual([]);
    expect(reported).toEqual(['registerAnswerLost']);
  });

  it('regression: the lookup fails too, in a database outage: the files stay, and are reported by their prefix', async () => {
    const deps = smallUpload();
    loseAnswer(deps.repo);
    const outage = new Error('Your account or project has exceeded the compute time quota.');
    deps.repo.findByPrefix = async () => { throw outage; };
    expect(await storeArtifact(deps, INPUT)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect([deps.repo.rows.size, deps.blobs.objects.size]).toEqual([1, 1]);
    expect(reported).toEqual(['findRegistered', 'store']);
    expect(lastReport).toMatchObject({ details: { context: { tenantId: 7, r2Prefix: 'models/7/art-1', filesKept: 1 } } });
    // An outage in the cause chain is never reported, so this error must not carry one.
    expect((lastReport?.err as Error).cause).toBeUndefined();
  });

  it('regression: the report of a failed lookup names the driver\'s reason, never the SQL or its parameters, and an outage is reported too', async () => {
    const deps = smallUpload();
    deps.repo.failInsert = refusedBy('08006', 'connection failure');
    const outage = new ServiceUnavailableError('The database is temporarily unavailable', { code: DATABASE_UNAVAILABLE_CODE });
    deps.repo.findByPrefix = async () => { throw new DrizzleQueryError('select "id" from "model_artifacts"', [7, 'models/7/art-1'], outage); };
    expect(await storeArtifact(deps, INPUT)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(reported).toEqual(['findRegistered', 'store']);
    const lookup = reports[0]!.err as Error;
    expect(lookup.message).toContain('The database is temporarily unavailable');
    expect(`${lookup.message}${lookup.stack}`).not.toMatch(/select "id"|models\/7\/art-1/);
    // The reporter drops an error with an outage in its cause chain.
    expect(isDatabaseUnavailable(lookup)).toBe(false);
  });

  it('regression: the insert commits after the lookup found no row: the files stay, and are reported by their prefix', async () => {
    const deps = smallUpload();
    const insert = deps.repo.insert.bind(deps.repo);
    let commit = async () => {};
    deps.repo.insert = async (record) => {
      commit = async () => { await insert(record); };
      throw new Error('fetch failed');
    };
    expect(await storeArtifact(deps, INPUT)).toMatchObject({ ok: false, code: 'storage_failed' });
    await commit();
    expect([deps.repo.rows.size, deps.blobs.objects.size]).toEqual([1, 1]);
    expect(reported).toEqual(['store']);
    expect(lastReport).toMatchObject({ details: { context: { r2Prefix: 'models/7/art-1', filesKept: 1 } } });
  });

  it.each(['08006', '40003', '57P01', 'EPIPE'])('regression: %s does not say the row was refused: the files stay', async (code) => {
    const deps = smallUpload();
    deps.repo.failInsert = refusedBy(code, 'server closed the connection');
    expect(await storeArtifact(deps, INPUT)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(deps.blobs.objects.size).toBe(1);
  });

  it.each(['22P05', '23503', '42703', '53300', '40001'])('control: the database refused the row (%s): the files are removed', async (code) => {
    const deps = smallUpload();
    deps.repo.failInsert = refusedBy(code, 'refused');
    expect(await storeArtifact(deps, INPUT)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect([deps.repo.rows.size, deps.blobs.objects.size]).toEqual([0, 0]);
    expect(reported).toEqual(['store']);
  });

  it.each([
    ['kept', new DrizzleQueryError('insert into "model_artifacts"', ['user-9', '{"files":[]}'], new Error('Error connecting to database', { cause: new Error('socket hang up') })), 'socket hang up'],
    ['removed', refusedBy('23503', 'violates foreign key constraint'), '23503: violates foreign key constraint'],
  ])('regression: the report of files %s names the driver\'s reason, never the SQL or its parameters', async (_files, failure, reason) => {
    const deps = smallUpload();
    deps.repo.failInsert = failure;
    await storeArtifact(deps, INPUT);
    const error = lastReport?.err as Error;
    expect(error.message).toContain(reason);
    expect(`${error.message}${error.stack}${JSON.stringify(lastReport?.details)}`).not.toMatch(/insert into|user-9|"files":\[/);
    expect(error.cause).toBeUndefined();
  });
});

describe('registerExistingArtifact when another caller holds the prefix', () => {
  const PREFIX = projectEvermindRef(7, 3, 1);
  const INPUT = { tenantId: 7, format: 'evermind' as const, r2Prefix: PREFIX, paths: ['model.evermind'] };
  async function stored() {
    const blobs = new FakeBlobStore();
    await blobs.put(`${PREFIX}/model.evermind`, evermindBytes(), 'application/octet-stream');
    let n = 0;
    return { repo: new FakeArtifactRepository(), blobs, spans: new FakeSpanSink(), newId: () => `art-${++n}` };
  }
  const conflict = () => refusedBy('23505', 'duplicate key value violates unique constraint "uq_model_artifacts_prefix"');

  it('regression: a caller of the same tenant registered it first: its row, created false, no second span and nothing reported', async () => {
    const deps = await stored();
    const insert = deps.repo.insert.bind(deps.repo);
    // The other caller's insert lands between this one's lookup and its insert.
    deps.repo.insert = async (record) => { await insert({ ...record, id: 'theirs', traceId: 'a'.repeat(32) }); throw conflict(); };
    expect(await registerExistingArtifact(deps, INPUT)).toMatchObject({ ok: true, created: false, artifact: { id: 'theirs', traceId: 'a'.repeat(32) } });
    expect(deps.repo.rows.size).toBe(1);
    expect(deps.spans.spans).toEqual([]);
    expect(reported).toEqual([]);
  });

  it('regression: another tenant\'s folder is refused, and its row is not adopted', async () => {
    const deps = await stored();
    expect(await registerExistingArtifact(deps, INPUT)).toMatchObject({ ok: true, created: true });
    expect(await registerExistingArtifact(deps, { ...INPUT, tenantId: 8 })).toMatchObject({ ok: false, code: 'missing_file' });
    expect([...deps.repo.rows.values()].map((row) => row.tenantId)).toEqual([7]);
  });

  it('regression: a conflict with a row this tenant does not own fails, and never adopts it', async () => {
    const deps = await stored();
    const insert = deps.repo.insert.bind(deps.repo);
    deps.repo.insert = async (record) => { await insert({ ...record, id: 'theirs', tenantId: 8 }); throw conflict(); };
    await expect(registerExistingArtifact(deps, INPUT)).rejects.toThrow(RegistrationRejectedError);
    expect(deps.repo.rows.size).toBe(1);
  });
});
