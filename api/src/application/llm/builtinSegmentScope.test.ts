import { describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { portfolios } from '../../infrastructure/database/schema';

vi.mock('../../infrastructure/auth/segmentResolver', () => ({ resolveSegment: vi.fn(async () => 'seg-1') }));

import { inSegment, requireSegmentRow, updateSegmentRow } from './builtinSegmentScope';
import type { BuiltinCtx } from './builtinToolContext';

/** A drizzle-shaped chain whose terminal call resolves `rows`; records the table it was aimed at. */
function chainDb(rows: unknown[]) {
  const terminal = { limit: async () => rows, returning: async () => rows };
  const chain = { where: () => terminal, set: () => chain, from: () => chain };
  return { select: () => chain, update: () => chain } as unknown as BuiltinCtx['db'];
}

const ctxWith = (rows: unknown[]): BuiltinCtx => ({ db: chainDb(rows), tenantId: 7 } as unknown as BuiltinCtx);

describe('inSegment', () => {
  it('scopes by id, tenant and segment together', () => {
    const { sql, params } = new PgDialect().sqlToQuery(inSegment(portfolios, { tenantId: 7 } as BuiltinCtx, 'seg-1', 'p1'));
    expect(sql).toContain('"id"');
    expect(sql).toContain('"tenant_id"');
    expect(sql).toContain('"segment_id"');
    expect(params).toEqual(['p1', 7, 'seg-1']);
  });
});

describe('requireSegmentRow', () => {
  it('returns the row with the resolved segment id', async () => {
    const out = await requireSegmentRow(ctxWith([{ id: 'p1' }]), portfolios, 'p1', 'portfolio');
    expect(out).toEqual({ row: { id: 'p1' }, seg: 'seg-1' });
  });

  it('throws "<label> not found" when no row is in the caller segment', async () => {
    await expect(requireSegmentRow(ctxWith([]), portfolios, 'p1', 'portfolio')).rejects.toThrow('portfolio not found');
  });
});

describe('updateSegmentRow', () => {
  it('returns the updated row', async () => {
    const row = await updateSegmentRow(ctxWith([{ id: 'p1', name: 'n' }]), portfolios, 'seg-1', 'p1', { name: 'n' }, 'portfolio');
    expect(row).toEqual({ id: 'p1', name: 'n' });
  });

  it('regression: an update matching no row in the segment still throws "<label> not found"', async () => {
    await expect(updateSegmentRow(ctxWith([]), portfolios, 'seg-1', 'p1', {}, 'key result')).rejects.toThrow('key result not found');
  });
});
