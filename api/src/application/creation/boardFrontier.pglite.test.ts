/**
 * The board frontier against REAL Postgres (PGlite): the frontier write sets `preview.frontier` in
 * place and nothing else, and every preview rebuild keeps the frontier the ROW holds at write time.
 *
 * What PGlite cannot prove: a true cross-connection race. It is ONE session, so "a frontier write
 * concurrent with a graph write" is the frontier write landing between the graph writer building
 * its preview and its UPDATE running — exactly the window a value read earlier would lose.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { buildPreview } from './creationGraphWriter';
import { previewCopyingFrontier, previewKeepingFrontier, writeBoardFrontier } from './boardFrontier';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

const BOARD = '11111111-1111-4111-8111-111111111111';
const COPY_SOURCE = '22222222-2222-4222-8222-222222222222';
const TENANT = 7;

let client: PGlite;
let db: Db;

beforeAll(async () => {
  client = new PGlite();
  // The columns these statements touch; the real table has more, none of which they read or write.
  await client.exec(`CREATE TABLE creation_sessions (
    id uuid PRIMARY KEY, tenant_id integer NOT NULL, status varchar(16) NOT NULL DEFAULT 'active',
    canvas_revision integer NOT NULL DEFAULT 1, preview jsonb
  )`);
  db = drizzle(client) as unknown as Db;
});

afterAll(async () => { await client.close(); });

beforeEach(async () => {
  await client.exec('DELETE FROM creation_sessions');
  await client.query(`INSERT INTO creation_sessions (id, tenant_id, canvas_revision, preview) VALUES ($1, $2, 4, $3)`, [BOARD, TENANT, JSON.stringify({ objectCount: 0, kinds: [], objects: [] })]);
});

const row = async (id = BOARD) => (await client.query<{ preview: Record<string, unknown> | null; status: string; canvas_revision: number }>(
  'SELECT preview, status, canvas_revision FROM creation_sessions WHERE id = $1', [id])).rows[0]!;

const objects = [{ id: 'a', kind: 'idea', content: { title: 'Dog walking' } }];

describe('writeBoardFrontier', () => {
  it('regression: sets preview.frontier in place, keeps the card face, and bumps no version', async () => {
    expect(await writeBoardFrontier(db, { id: BOARD, tenantId: TENANT }, 'run')).toBe(true);
    const after = await row();
    expect(after.preview).toEqual({ objectCount: 0, kinds: [], objects: [], frontier: 'run' });
    expect(after.canvas_revision).toBe(4);
  });

  it('regression: a deleted board is not written', async () => {
    await client.query(`UPDATE creation_sessions SET status = 'deleted' WHERE id = $1`, [BOARD]);
    expect(await writeBoardFrontier(db, { id: BOARD, tenantId: TENANT }, 'run')).toBe(false);
    expect((await row()).preview).not.toHaveProperty('frontier');
  });

  it('regression: another tenant\'s board is not written', async () => {
    expect(await writeBoardFrontier(db, { id: BOARD, tenantId: TENANT + 1 }, 'run')).toBe(false);
  });
});

describe('previewKeepingFrontier', () => {
  it('regression: a graph write concurrent with a frontier write keeps the frontier', async () => {
    // The graph writer builds its preview first (it knows nothing of a frontier)…
    const rebuilt = previewKeepingFrontier(buildPreview(objects));
    // …a device reports the stage in between…
    await writeBoardFrontier(db, { id: BOARD, tenantId: TENANT }, 'measure');
    // …and the graph write lands after it.
    await db.execute(sql`UPDATE creation_sessions SET preview = ${rebuilt} WHERE id = ${BOARD}`);
    expect((await row()).preview).toMatchObject({ objectCount: 1, kinds: ['idea'], frontier: 'measure' });
  });

  it('regression: a board with no frontier still has none after a graph write', async () => {
    await db.execute(sql`UPDATE creation_sessions SET preview = ${previewKeepingFrontier(buildPreview(objects))} WHERE id = ${BOARD}`);
    expect((await row()).preview).not.toHaveProperty('frontier');
    expect((await row()).preview).toMatchObject({ objectCount: 1 });
  });
});

describe('previewCopyingFrontier', () => {
  it('regression: a copy starts at its source\'s stage', async () => {
    await client.query(`INSERT INTO creation_sessions (id, tenant_id, preview) VALUES ($1, $2, $3)`, [COPY_SOURCE, TENANT, JSON.stringify({ objectCount: 1, frontier: 'run' })]);
    const result = await db.execute(sql`SELECT ${previewCopyingFrontier(buildPreview(objects), { id: COPY_SOURCE, tenantId: TENANT })} AS preview`);
    expect((result as unknown as { rows: Array<{ preview: Record<string, unknown> }> }).rows[0]!.preview).toMatchObject({ objectCount: 1, frontier: 'run' });
  });

  it('regression: a source in another tenant is never read (the copy carries no frontier from it)', async () => {
    await client.query(`INSERT INTO creation_sessions (id, tenant_id, preview) VALUES ($1, $2, $3)`, [COPY_SOURCE, TENANT, JSON.stringify({ objectCount: 1, frontier: 'run' })]);
    const result = await db.execute(sql`SELECT ${previewCopyingFrontier(buildPreview(objects), { id: COPY_SOURCE, tenantId: TENANT + 1 })} AS preview`);
    expect((result as unknown as { rows: Array<{ preview: Record<string, unknown> }> }).rows[0]!.preview).not.toHaveProperty('frontier');
  });

  it('regression: the copy of a board with no frontier has none', async () => {
    const result = await db.execute(sql`SELECT ${previewCopyingFrontier(buildPreview(objects), { id: BOARD, tenantId: TENANT })} AS preview`);
    expect((result as unknown as { rows: Array<{ preview: Record<string, unknown> }> }).rows[0]!.preview).not.toHaveProperty('frontier');
  });
});
