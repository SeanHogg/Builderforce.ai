import { describe, expect, it } from 'vitest';
import {
  CANVAS_ENTITY_TYPES,
  UNBOUND_DESTINATION,
  countPending,
  createMemoryLocalFirstStore,
  isCanvasOnlyPush,
  pushRoundFor,
  type EntityDestination,
  type JournalEvent,
  type LocalEntityType,
} from './index.js';
import { pickRound } from './syncRound.js';

const BOUND: EntityDestination = { kind: 'bound', tenantId: '7' };
const AT = '2026-12-30T12:00:00.000Z';
const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const of = (...types: string[]) => types.map((entityType) => ({ entityType }));

describe('isCanvasOnlyPush', () => {
  it('holds for a push of canvas entities to a workspace', () => {
    expect(isCanvasOnlyPush(BOUND, of(...CANVAS_ENTITY_TYPES))).toBe(true);
    expect(isCanvasOnlyPush({ ...BOUND, platformInstance: 'https://example.test', accountId: 'a' }, of('canvas-board'))).toBe(false);
  });

  it('regression: holds only for the workspace\'s own destination, a tenant and nothing else', () => {
    for (const extra of [{ platformInstance: 'https://example.test' }, { accountId: 'a' }, { repository: 'r' }]) {
      expect(isCanvasOnlyPush({ ...BOUND, ...extra }, of('canvas-board'))).toBe(false);
    }
    expect(isCanvasOnlyPush({ kind: 'bound' }, of('canvas-board'))).toBe(false);
  });

  it('does not hold with any other entity, with no event, or for a destination naming a project or a ticket', () => {
    expect(isCanvasOnlyPush(BOUND, of('canvas-board', 'chat'))).toBe(false);
    expect(isCanvasOnlyPush(BOUND, [])).toBe(false);
    expect(isCanvasOnlyPush({ ...BOUND, projectId: '1' }, of('canvas-board'))).toBe(false);
    expect(isCanvasOnlyPush({ ...BOUND, ticketId: '1' }, of('canvas-board'))).toBe(false);
    expect(isCanvasOnlyPush(UNBOUND_DESTINATION, of('canvas-board'))).toBe(false);
  });
});

describe('a round that sends only some events', () => {
  const only = (event: Readonly<JournalEvent>): boolean => isCanvasOnlyPush(BOUND, [event]);
  const limits = { maxEvents: 100, maxBytes: 1 << 20, at: Date.parse(AT) };

  /** A chat, a board, a card that waits on the board, a card that waits on the chat, a ticket — queued in that order. */
  async function mixed() {
    const store = createMemoryLocalFirstStore();
    const append = (n: number, entityType: LocalEntityType, dependsOn: string[] = []) => store.transact((tx) => tx.append({
      idempotencyKey: `${entityType}:${uuid(n)}:v1`, clientEntityId: uuid(n), entityType, operation: 'create',
      schemaVersion: 1, occurredAt: AT, dependsOn, destination: BOUND, payload: { n },
    }));
    await append(1, 'chat');
    await append(2, 'canvas-board');
    await append(3, 'canvas-object', [`canvas-board:${uuid(2)}:v1`]);
    await append(4, 'canvas-object', [`chat:${uuid(1)}:v1`]);
    await append(5, 'ticket');
    return store;
  }
  const rows = (batch: readonly JournalEvent[]): string[] => batch.map((event) => event.clientEntityId);

  it('regression: boards go up past work that is left out, and only what waits on that work stays', async () => {
    const store = await mixed();
    const picked = await store.read((tx) => pickRound(tx, BOUND, { ...limits, only }));
    expect(rows(picked.batch)).toEqual([uuid(2), uuid(3)]);
    // Not every pending event was considered, so a screen's hold mark must not be cleared by this round.
    expect(picked.whole).toBe(false);
  });

  it('a transaction without the store\'s indexes picks the same events', async () => {
    const store = await mixed();
    const picked = await store.read((tx) => pickRound(new Proxy(tx, {
      get(target, key) {
        if (key === 'pendingLookup' || key === 'pendingCount' || key === 'scanPendingOf') return undefined;
        const value = Reflect.get(target, key) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    }), BOUND, { ...limits, only }));
    expect(rows(picked.batch)).toEqual([uuid(2), uuid(3)]);
  });

  it('without a filter everything goes up, in order', async () => {
    const store = await mixed();
    const picked = await store.read((tx) => pickRound(tx, BOUND, limits));
    expect(rows(picked.batch)).toEqual([1, 2, 3, 4, 5].map(uuid));
    expect(picked.whole).toBe(true);
  });

  it('counts what is owed the same way, with and without a dead letter in the journal', async () => {
    const store = await mixed();
    expect(await store.read((tx) => countPending(tx, BOUND))).toBe(5);
    expect(await store.read((tx) => countPending(tx, BOUND, only))).toBe(3);
    await store.transact(async (tx) => {
      const ticket = (await tx.pending(BOUND)).find((event) => event.entityType === 'ticket')!;
      await tx.deadLetter(ticket.eventId, 'payload_invalid', AT);
    });
    expect(await store.read((tx) => countPending(tx, BOUND, only))).toBe(3);
  });
});

describe('pushRoundFor', () => {
  it('sends everything, boards only, or nothing', () => {
    const destination = { kind: 'bound', tenantId: '7' } as const;
    expect(pushRoundFor('all', destination)).toEqual({});
    expect(pushRoundFor('none', destination)).toEqual({ push: false });
    const { only } = pushRoundFor('boards', destination);
    expect(only?.({ entityType: CANVAS_ENTITY_TYPES[0] } as never)).toBe(true);
    expect(only?.({ entityType: 'chat' } as never)).toBe(false);
  });
});
