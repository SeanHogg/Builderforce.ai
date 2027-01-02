import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storageCapReachedError } from '../../domain/tenant/planLimitError';

const { assertAvailable } = vi.hoisted(() => ({ assertAvailable: vi.fn() }));
vi.mock('../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: assertAvailable }));

import { getTableColumns } from 'drizzle-orm';
import { buildDatabase } from '../../infrastructure/database/connection';
import { creationSessionEvents } from '../../infrastructure/database/schema';
import * as writer from './creationGraphWriter';
import { appendCreationEvent, creationEventStatement, shownEventColumns } from './creationEventWriter';

const realDb = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);
const event = { sessionId: 's1', revision: 3, actorType: 'user', actorRef: '7', eventType: 'session.merged', payload: { a: 1 } };

beforeEach(() => {
  assertAvailable.mockReset();
  assertAvailable.mockResolvedValue(undefined);
});

describe('creationEventStatement', () => {
  it('spells the event columns once, and leaves optional ones out when absent', () => {
    const { sql, params } = (creationEventStatement(realDb, event) as unknown as { toSQL(): { sql: string; params: unknown[] } }).toSQL();
    expect(sql).toContain('insert into "creation_session_events"');
    expect(params).toEqual(expect.arrayContaining(['s1', 3, 'user', '7', 'session.merged']));
    const withKey = (creationEventStatement(realDb, { ...event, idempotencyKey: 'k1', objectId: 'o1' }) as unknown as { toSQL(): { params: unknown[] } }).toSQL();
    expect(withKey.params).toEqual(expect.arrayContaining(['k1', 'o1']));
  });
});

describe('shownEventColumns', () => {
  it('regression: the database leaves out of an event what taking it back needs, and every other column is read', () => {
    const { sql } = (realDb.select(shownEventColumns()).from(creationSessionEvents) as unknown as { toSQL(): { sql: string } }).toSQL();
    expect(sql).toMatch(/case when jsonb_typeof\("payload"\) = 'object' then "payload" - 'restore'::text else "payload" end as "payload"/i);
    expect(Object.keys(shownEventColumns()).sort()).toEqual(Object.keys(getTableColumns(creationSessionEvents)).sort());
  });
});

describe('appendCreationEvent', () => {
  it('regression: bypassing inserts now go through creationGraphWriter (one writer, re-exported)', () => {
    expect(writer.appendCreationEvent).toBe(appendCreationEvent);
    expect(writer.creationEventStatement).toBe(creationEventStatement);
  });

  it('regression: storage cap blocks capped writers at 100% (the event is not written)', async () => {
    assertAvailable.mockRejectedValue(storageCapReachedError({ usedBytes: 9, capBytes: 9, plan: 'free' }));
    const insert = vi.fn();
    const db = { insert } as never;
    await expect(appendCreationEvent(db, 4, event)).rejects.toMatchObject({ status: 402, code: 'storage_cap_reached' });
    expect(insert).not.toHaveBeenCalled();
  });

  it('asserts the cap for the tenant, forwarding a system exemption, then inserts', async () => {
    const values = vi.fn(async () => undefined);
    const db = { insert: () => ({ values }) } as never;
    await appendCreationEvent(db, 4, event, { exempt: 'cleanup' });
    expect(assertAvailable).toHaveBeenCalledWith(db, 4, { exempt: 'cleanup' });
    expect(values).toHaveBeenCalledTimes(1);
  });
});
