// @vitest-environment jsdom
/** When a draft that was put away may be deleted: its time, and the pages that keep it. */
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT, AT, openTestLocks } from './boardTestkit';
import { PUT_AWAY_GRACE_MS, holdPutAway, keepDraft, putAwayExpired, releasePutAway, unlessKept } from './putAwayDrafts';

describe('its time', () => {
  const later = Date.parse(AT) + PUT_AWAY_GRACE_MS, draft = { destination: UNBOUND_DESTINATION, putAway: AT, updatedAt: AT };

  it('is over a day after it was put away, or after its last change where it does not say when', () => {
    expect(putAwayExpired(draft, later)).toBe(true);
    expect(putAwayExpired(draft, later - 1)).toBe(false);
    expect(putAwayExpired({ ...draft, putAway: true }, later)).toBe(true);
    for (const putAway of [null, undefined]) expect(putAwayExpired({ ...draft, putAway }, later)).toBe(false);
  });

  it('regression: is never over for a workspace\'s board', () => {
    expect(putAwayExpired({ ...draft, destination: ACCOUNT }, later)).toBe(false);
  });
});

describe('the pages that keep it', () => {
  beforeEach(() => { Object.defineProperty(navigator, 'locks', { configurable: true, value: openTestLocks() }); });
  afterEach(() => { Reflect.deleteProperty(navigator, 'locks'); });

  const deletes = async (boardId: string): Promise<boolean> => {
    const work = vi.fn(async () => undefined);
    await unlessKept(boardId, work);
    return work.mock.calls.length > 0;
  };

  it('regression: may be several, and it is kept until the last of them lets go', async () => {
    const first = await keepDraft('d'), second = await keepDraft('d');
    first();
    expect(await deletes('d')).toBe(false);
    second();
    await vi.waitFor(async () => expect(await deletes('d')).toBe(true));
  });

  it('one that can bring it back keeps it until it is back, asked for twice or not', async () => {
    await Promise.all([holdPutAway('e'), holdPutAway('e')]);
    expect(await deletes('e')).toBe(false);
    releasePutAway('e');
    await vi.waitFor(async () => expect(await deletes('e')).toBe(true));
  });

  it('regression: one that opens it while it is being deleted reads it afterwards', async () => {
    const order: string[] = [];
    let begin: () => void = () => undefined, finish: () => void = () => undefined;
    const begun = new Promise<void>((resolve) => { begin = resolve; }), finished = new Promise<void>((resolve) => { finish = resolve; });
    const deleting = unlessKept('f', async () => { begin(); await finished; order.push('deleted'); });
    await begun;
    const opening = keepDraft('f').then((letGo) => { order.push('open'); letGo(); });
    finish();
    await Promise.all([deleting, opening]);
    expect(order).toEqual(['deleted', 'open']);
  });
});
