/**
 * The chunked-upload session store's SQL against REAL Postgres (PGlite): `listStale`'s activity
 * subquery and claim filter, the ONE claim (`claimComplete`), the release that clears only its own
 * claim, and the part insert that tests the claim inside its own statement. The schema is
 * migration 1425 plus 1426's `completing_at` column.
 */
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../database/connection';
import type { NewUploadSessionRecord } from '../../application/modelArtifacts/chunkedUpload/uploadSessionPorts';
import { UploadSessionDbRepository } from './uploadSessionDbRepository';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

let pg: PGlite;
let repo: UploadSessionDbRepository;

const NOW = new Date('2026-12-24T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
/** A UTC timestamp literal for a `timestamp` (without time zone) column. */
const ts = (d: Date) => `'${d.toISOString().replace('T', ' ').replace('Z', '')}'`;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function session(n: number, tenantId = 1): NewUploadSessionRecord {
  return {
    id: id(n),
    tenantId,
    artifactId: id(100 + n),
    format: 'gguf',
    jobId: null,
    files: [{ path: 'model.gguf', bytes: 10, key: `models/${tenantId}/${id(100 + n)}/model.gguf`, multipartUploadId: `mpu-${n}`, contentType: 'application/octet-stream' }],
    architecture: null,
    license: null,
    adapterOf: null,
    base: null,
    traceId: 'c'.repeat(32),
    createdBy: null,
  };
}

const part = (n: number, etag = 'e1') => ({ uploadId: id(n), path: 'model.gguf', partNumber: 1, etag, sha256: 'a'.repeat(64), bytes: 10, header: new Uint8Array([71, 71, 85, 70]) });
const setCreated = (n: number, at: Date) => pg.exec(`UPDATE model_artifact_uploads SET created_at = ${ts(at)} WHERE id = '${id(n)}'`);
const setClaim = (n: number, at: Date | null) => pg.exec(`UPDATE model_artifact_uploads SET completing_at = ${at ? ts(at) : 'NULL'} WHERE id = '${id(n)}'`);
const setPartTime = (n: number, at: Date) => pg.exec(`UPDATE model_artifact_upload_parts SET created_at = ${ts(at)} WHERE upload_id = '${id(n)}'`);
const partRows = async (n: number) => (await pg.query<{ etag: string }>(`SELECT etag FROM model_artifact_upload_parts WHERE upload_id = '${id(n)}'`)).rows;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`SET TIME ZONE 'UTC'`);
  await pg.exec('CREATE TABLE tenants (id integer PRIMARY KEY); INSERT INTO tenants (id) VALUES (1), (2);');
  await pg.exec('CREATE TABLE users (id varchar(36) PRIMARY KEY);');
  await pg.exec('CREATE TABLE ide_training_jobs (id text PRIMARY KEY);');
  await pg.exec(readFileSync(new URL('../../../migrations/1425_ide_training_jobs_output_format.sql', import.meta.url), 'utf8'));
  // 1426's column (the rest of 1426 touches model_evals, which this store never reads).
  await pg.exec('ALTER TABLE model_artifact_uploads ADD COLUMN IF NOT EXISTS completing_at timestamp;');
  repo = new UploadSessionDbRepository(drizzle(pg) as unknown as Db);
});
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  await pg.exec('DELETE FROM model_artifact_uploads');
});

describe('UploadSessionDbRepository.listStale (SQL)', () => {
  it('names idle, unclaimed or stale-claimed sessions of the tenant, oldest first, up to the limit', async () => {
    // 1: idle 2 days, no parts → stale.
    await repo.insert(session(1));
    await setCreated(1, ago(48 * HOUR));
    // 2: opened 2 days ago, but a part arrived a minute ago → active.
    await repo.insert(session(2));
    await repo.putPart(part(2));
    await setCreated(2, ago(48 * HOUR));
    await setPartTime(2, ago(60_000));
    // 3: idle, a LIVE claim holds it → kept.
    await repo.insert(session(3));
    await setCreated(3, ago(47 * HOUR));
    await setClaim(3, ago(60_000));
    // 4: idle, a STALE claim (a crashed complete) → stale.
    await repo.insert(session(4));
    await setCreated(4, ago(46 * HOUR));
    await setClaim(4, ago(HOUR));
    // 5: idle, but another tenant's → never listed.
    await repo.insert(session(5, 2));
    await setCreated(5, ago(49 * HOUR));
    // 6: idle by its own time, but its newest part is old too → stale by the part's time.
    await repo.insert(session(6));
    await repo.putPart(part(6));
    await setCreated(6, ago(45 * HOUR));
    await setPartTime(6, ago(30 * HOUR));

    const cutoffs = { idleBefore: ago(24 * HOUR), claimStaleBefore: ago(15 * 60_000) };
    expect((await repo.listStale(1, cutoffs, 10)).map((s) => s.id)).toEqual([id(1), id(4), id(6)]);
    expect((await repo.listStale(1, cutoffs, 1)).map((s) => s.id)).toEqual([id(1)]);
  });
});

describe('UploadSessionDbRepository claim (SQL)', () => {
  it('regression: one claim, stamped with the caller\'s now; a second is refused; another tenant never claims', async () => {
    await repo.insert(session(1));
    expect(await repo.claimComplete(2, id(1), ago(15 * 60_000), NOW)).toBeNull();
    const claimed = await repo.claimComplete(1, id(1), ago(15 * 60_000), NOW);
    expect(claimed?.getTime()).toBe(NOW.getTime());
    expect(await repo.claimComplete(1, id(1), ago(15 * 60_000), NOW)).toBeNull();
  });

  it('regression: releaseClaim clears only its own claim, never one another caller retook', async () => {
    await repo.insert(session(1));
    const first = await repo.claimComplete(1, id(1), ago(15 * 60_000), ago(HOUR));
    // The first claim is stale by NOW: a later caller retakes it.
    const second = await repo.claimComplete(1, id(1), ago(15 * 60_000), NOW);
    expect(second?.getTime()).toBe(NOW.getTime());
    await repo.releaseClaim(id(1), first!);
    expect((await repo.findForTenant(1, id(1)))!.completingAt?.getTime()).toBe(NOW.getTime());
    await repo.releaseClaim(id(1), second!);
    expect((await repo.findForTenant(1, id(1)))!.completingAt).toBeNull();
  });
});

describe('UploadSessionDbRepository.putPart (SQL)', () => {
  it('regression: a part lands, a re-sent part replaces it, and nothing lands once a claim holds the upload', async () => {
    await repo.insert(session(1));
    expect(await repo.putPart(part(1, 'e1'))).toBe(true);
    expect(await repo.putPart(part(1, 'e2'))).toBe(true);
    expect(await partRows(1)).toEqual([{ etag: 'e2' }]);
    expect(new TextDecoder().decode((await repo.readHeader(id(1), 'model.gguf'))!)).toBe('GGUF');

    await repo.claimComplete(1, id(1), ago(15 * 60_000), NOW);
    expect(await repo.putPart(part(1, 'e3'))).toBe(false);
    expect(await partRows(1)).toEqual([{ etag: 'e2' }]);
  });

  it('regression: a part for an upload that does not exist stores nothing', async () => {
    expect(await repo.putPart(part(9))).toBe(false);
    expect(await partRows(9)).toEqual([]);
  });
});
