import { describe, it, expect } from 'vitest';
import { GuestRoomStore } from './guestRoomStore';
import type { RoomMeta } from './guestRoomModel';
import { GUEST_ROOM_LIMITS } from '../../domain/tenant/PlanLimits';

function store(): GuestRoomStore {
  return new GuestRoomStore({} as DurableObjectStorage);
}

function metaCreatedAt(createdAt: string): RoomMeta {
  return { createdAt } as RoomMeta;
}

describe('GuestRoomStore.isExpired', () => {
  it('a freshly created room is not expired', () => {
    expect(store().isExpired(metaCreatedAt(new Date().toISOString()))).toBe(false);
  });

  it('a room older than the ttl is expired', () => {
    const old = new Date(Date.now() - (GUEST_ROOM_LIMITS.ttlMinutes + 1) * 60_000).toISOString();
    expect(store().isExpired(metaCreatedAt(old))).toBe(true);
  });

  it('regression: unparseable createdAt counts as expired (NaN expiry wipes the room)', () => {
    expect(store().isExpired(metaCreatedAt('not-a-date'))).toBe(true);
  });
});
