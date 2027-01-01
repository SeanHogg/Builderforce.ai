/** The fake server answers a board's header as the real API does: both are held to one table (`boardHeaderCases.pglite.test.ts` in `api`). */
import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import { BOARD_HEADER_CASES, type BoardHeaderCase } from '@builderforce/creation-canvas-contract/testing';
import type { SyncReceipt } from '@builderforce/local-first';
import { describe, expect, it } from 'vitest';
import { CANVAS_BOARD, CANVAS_OBJECT, type BoardPayload } from './boardRecords';
import { ACCOUNT, AT, createFakeBoardServer, uuid, type FakeBoardServer } from './boardTestkit';

/** One write as a test names it. */
interface Write { entityType?: string; id: string; operation: string; payload: unknown; base?: number }

/** What the fake answers to one write: its status, with the detail where it gives one. */
async function send(server: FakeBoardServer, { entityType = CANVAS_BOARD, id, operation, payload, base }: Write): Promise<string> {
  const event = {
    eventId: uuid(), clientEntityId: id, entityType, operation, schemaVersion: 1, localSequence: 1, occurredAt: AT,
    ...(base === undefined ? {} : { baseVersion: base }), dependsOn: [], destination: ACCOUNT, payload,
  };
  const response = await server.fetch('https://api.example/push', { method: 'POST', headers: {}, body: JSON.stringify({ deviceId: 'device-a', events: [event] }) });
  const [receipt] = (await response.json() as { receipts: SyncReceipt[] }).receipts;
  return receipt!.detail ? `${receipt!.status}:${receipt!.detail}` : receipt!.status;
}

/** What the fake answers to the writes of a case, and what it holds for the board then. */
async function play({ writes }: BoardHeaderCase, oldApi: boolean) {
  const server = createFakeBoardServer({ oldApi });
  const boardId = uuid();
  const answers: string[] = [];
  for (const { operation, payload, base } of writes) answers.push(await send(server, { id: boardId, operation, payload, base }));
  const row = server.entity(CANVAS_BOARD, boardId);
  const { title, mode, folder } = (row?.payload ?? {}) as BoardPayload;
  return { answers, stored: row && { version: row.version, title, mode, folder } };
}

describe('a board header on the fake server', () => {
  it.each(BOARD_HEADER_CASES.map((entry) => [entry.name, entry] as const))('regression: %s', async (_name, entry) => {
    expect(await play(entry, false)).toEqual({ answers: entry.writes.map(({ answer }) => answer), stored: entry.stored });
  });
});

it.each([['', false, 'rejected:canvas_board_deleted', 'rejected:canvas_board_deleted'], [' from before', true, 'conflict:entity_already_imported', 'conflict:entity_deleted']] as const)(
  'regression: a deleted board on an API%s takes no object and no name, and is not made again', async (_which, oldApi, madeAgain, renamed) => {
    const server = createFakeBoardServer({ oldApi });
    const id = uuid();
    await send(server, { id, operation: 'create', payload: { title: UNNAMED_SESSION } });
    expect(await send(server, { id, operation: 'delete', payload: null, base: 1 })).toBe('accepted');
    expect(await send(server, { id, operation: 'create', payload: { title: UNNAMED_SESSION } })).toBe(madeAgain);
    expect(await send(server, { id, operation: 'create', payload: { title: 'Plans' } })).toBe(madeAgain);
    expect(await send(server, { id, operation: 'update', payload: { title: 'Late', titleWas: null }, base: 2 })).toBe(renamed);
    expect(await send(server, { entityType: CANVAS_OBJECT, id: uuid(), operation: 'create', payload: { boardId: id } })).toBe('rejected:canvas_board_deleted');
  });

describe('a board header on an API from before, which takes it whole', () => {
  it.each(BOARD_HEADER_CASES.map((entry) => [entry.name, entry] as const))('regression: %s', async (_name, entry) => {
    const { answers, stored } = await play(entry, true);
    const before = entry.before ?? { answers: entry.writes.map(({ answer }) => answer), stored: { version: entry.stored.version, title: entry.stored.title, mode: entry.stored.mode } };
    expect(answers).toEqual(before.answers);
    expect(stored && { version: stored.version, title: stored.title, mode: stored.mode }).toEqual(before.stored);
  });
});
