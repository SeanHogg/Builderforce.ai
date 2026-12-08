import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const probeVendor = vi.fn(async () => ({ vendor: 'x' }));
const persistProbe = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('../llm/vendorHealthProbe', () => ({ probeVendor: () => probeVendor() }));
vi.mock('../llm/vendorProbeStore', () => ({ persistProbe: (...a: unknown[]) => persistProbe(...a) }));
vi.mock('../../infrastructure/database/connection', () => ({ buildTransactionalDatabase: () => ({ tx: true }) }));

const { parseTraceBlob, searchLlmTraces, getLlmTrace } = await import('./adminLlmTraces');
const { runManualVendorProbe } = await import('./adminLlmHealth');

describe('parseTraceBlob', () => {
  it('parses JSON, passes null, and surfaces junk as the raw string', () => {
    expect(parseTraceBlob('{"a":1}')).toEqual({ a: 1 });
    expect(parseTraceBlob(null)).toBeNull();
    expect(parseTraceBlob('not json')).toBe('not json');
  });
});

describe('searchLlmTraces', () => {
  it('returns the result rows and binds every filter', async () => {
    const db = fakeDb([Object.assign([], { rows: [{ traceId: 't' }] })]);
    const rows = await searchLlmTraces(db as unknown as Db, { q: 'abc', tenantId: 3, model: null, success: false, outcome: null, days: 7, limit: 50, offset: 0 });
    expect(rows).toEqual([{ traceId: 't' }]);
    const q = new PgDialect().sqlToQuery(db.calls[0]!.args[0] as SQL);
    expect(q.params).toEqual(expect.arrayContaining([7, '%abc%', 3, false, 50, 0]));
  });
});

describe('getLlmTrace', () => {
  it('is null for an unknown trace', async () => {
    expect(await getLlmTrace(fakeDb([[]]) as unknown as Db, 'nope')).toBeNull();
  });
  it('parses blobs, ISO-dates createdAt and exposes the tenant for the audit', async () => {
    const at = new Date();
    const db = fakeDb([[{ traceId: 't', tenantId: 9, createdAt: at, requestBody: '{"m":1}', responseBody: 'raw', attempts: null }]]);
    const res = await getLlmTrace(db as unknown as Db, 't');
    expect(res!.tenantId).toBe(9);
    expect(res!.trace).toMatchObject({ createdAt: at.toISOString(), requestBody: { m: 1 }, responseBody: 'raw', attempts: null });
  });
});

describe('runManualVendorProbe', () => {
  it('persists the probe as manual and returns it', async () => {
    expect(await runManualVendorProbe({} as never, 'x' as never)).toEqual({ vendor: 'x' });
    expect(persistProbe).toHaveBeenCalledWith({ tx: true }, { vendor: 'x' }, 'manual');
  });
});
