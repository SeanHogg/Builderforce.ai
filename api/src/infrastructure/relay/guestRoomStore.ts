import { GUEST_ROOM_LIMITS } from '../../domain/tenant/guestLimits';
import { clean, expiresAtMs, type Participant, type RoomMessage, type RoomMeta } from './guestRoomModel';

/**
 * The room's persisted state: meta (incl. the turn counter), the bounded transcript, the
 * participant roster, who has already claimed the room, and the shared canvas slot. Memory
 * is the working copy; every mutation writes through to Durable Object storage.
 */
export class GuestRoomStore {
  /** Monotonic message id. Seeded from the retained window's HIGHEST id, not its
   *  length — after trimming, `length` would re-issue ids that are still in use. */
  private seq = 0;
  meta: RoomMeta | null = null;
  messages: RoomMessage[] = [];
  participants: Participant[] = [];
  /** Visitors who have already converted this room into a real account chat. */
  claimedBy: string[] = [];

  constructor(private readonly storage: DurableObjectStorage) {}

  /** Hydrate before ANY request is served — the turn counter must never restart
   *  at zero just because the DO was evicted between two sends. */
  async hydrate(): Promise<void> {
    this.meta = (await this.storage.get<RoomMeta>('meta')) ?? null;
    this.messages = (await this.storage.get<RoomMessage[]>('messages')) ?? [];
    this.participants = (await this.storage.get<Participant[]>('participants')) ?? [];
    this.claimedBy = (await this.storage.get<string[]>('claimed')) ?? [];
    this.seq = this.messages.reduce((max, m) => Math.max(max, m.id), 0);
  }

  isExpired(meta: RoomMeta): boolean {
    // NaN expiry (unparseable createdAt) must count as expired, so test "alive" and negate.
    return !(Date.now() < expiresAtMs(meta));
  }

  /** Forget everything, in memory and in storage. A storage failure is handed to `onError`, not thrown. */
  async wipe(onError: (error: unknown) => void): Promise<void> {
    this.meta = null;
    this.messages = [];
    this.participants = [];
    this.claimedBy = [];
    this.seq = 0;
    await this.storage.deleteAll().catch(onError);
  }

  async create(meta: RoomMeta): Promise<void> {
    this.meta = meta;
    await this.saveMeta(meta);
  }

  async saveMeta(meta: RoomMeta): Promise<void> {
    await this.storage.put('meta', meta);
  }

  /**
   * Record (or refresh) a participant. Returns false when the room is full.
   * Re-admitting an existing visitor is deliberately idempotent: that is also the
   * path a participant takes when their short-lived guest token is renewed
   * mid-session, and renewing a token must never cost them their seat.
   */
  async admit(visitorId: string, name: string): Promise<boolean> {
    const now = new Date().toISOString();
    const existing = this.participants.find((p) => p.visitorId === visitorId);
    if (existing) {
      existing.lastSeenAt = now;
      if (name) existing.name = name;
    } else {
      if (this.participants.length >= GUEST_ROOM_LIMITS.maxParticipants) return false;
      this.participants.push({ visitorId, name: name || 'Guest', joinedAt: now, lastSeenAt: now });
    }
    await this.saveParticipants();
    return true;
  }

  async remove(visitorId: string): Promise<void> {
    this.participants = this.participants.filter((p) => p.visitorId !== visitorId);
    await this.saveParticipants();
  }

  saveParticipants(): Promise<void> {
    return this.storage.put('participants', this.participants);
  }

  /** Record that this visitor converted the room into an account chat. */
  async markClaimed(visitorId: string): Promise<void> {
    this.claimedBy = [...this.claimedBy, visitorId];
    await this.storage.put('claimed', this.claimedBy);
  }

  /** Append transcript messages (capped), re-number the retained window, and return the ones just created. */
  async append(messages: Array<{ role?: string; content?: string; metadata?: string | null }>): Promise<RoomMessage[]> {
    const now = new Date().toISOString();
    const created: RoomMessage[] = messages.slice(0, 20).map((m) => ({
      id: ++this.seq,
      role: clean(m.role, 24) || 'user',
      content: clean(m.content, GUEST_ROOM_LIMITS.maxMessageChars),
      metadata: typeof m.metadata === 'string' ? m.metadata.slice(0, 4_000) : null,
      seq: 0,
      createdAt: now,
    }));
    this.messages = [...this.messages, ...created].slice(-GUEST_ROOM_LIMITS.maxMessages);
    // `seq` is the position in the retained window — the timeline orders by it.
    this.messages.forEach((m, i) => { m.seq = i; });
    await this.storage.put('messages', this.messages);
    return this.messages.slice(-created.length);
  }

  getCanvas(): Promise<{ snapshot: string; updatedAt: string } | undefined> {
    return this.storage.get<{ snapshot: string; updatedAt: string }>('canvas');
  }

  async putCanvas(snapshot: string): Promise<void> {
    await this.storage.put('canvas', { snapshot, updatedAt: new Date().toISOString() });
  }
}
