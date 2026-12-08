import { GUEST_CHAT_LIMITS, GUEST_ROOM_LIMITS } from '../../domain/tenant/guestLimits';

/** The two socket channels a guest room carries. Frames relay only within their own channel. */
export type Channel = 'chat' | 'media';

/** Which surface a room was opened from — see {@link RoomMeta.surface}. */
export type RoomSurface = 'chat' | 'canvas';

export interface RoomMeta {
  code: string;
  title: string;
  /**
   * What this room IS, which decides where its invite link points. A room opened
   * from the Brain chat drops invitees into the chat; one opened from the Creation
   * Canvas drops them onto the canvas. Getting this wrong means someone shares
   * their board and their friend lands in an empty chat.
   */
  surface: RoomSurface;
  /** ISO timestamp — the TTL clock starts here. */
  createdAt: string;
  hostVisitorId: string;
  /** UTC day (`YYYY-MM-DD`) the turn counter belongs to. */
  day: string;
  /** Combined turns spent by everyone in the room today. */
  turns: number;
  /** Recently charged turn ids — makes a re-send of the same turn idempotent. */
  turnIds: string[];
}

export interface RoomMessage {
  id: number;
  role: string;
  content: string;
  metadata: string | null;
  seq: number;
  createdAt: string;
}

export interface Participant {
  visitorId: string;
  name: string;
  joinedAt: string;
  lastSeenAt: string;
}

/** Public room state handed to a participant's UI. */
export interface RoomState {
  code: string;
  title: string;
  surface: RoomSurface;
  createdAt: string;
  expiresAt: string;
  isHost: boolean;
  participants: Array<{ name: string; isHost: boolean; joinedAt: string }>;
  maxParticipants: number;
  used: number;
  remaining: number;
  limit: number;
}

export function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

export function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

export function expiresAtMs(meta: RoomMeta): number {
  return Date.parse(meta.createdAt) + GUEST_ROOM_LIMITS.ttlMinutes * 60_000;
}

/** Roll the counter onto today when the stored day is stale. Mutates `meta`. */
export function rollDay(meta: RoomMeta): RoomMeta {
  const today = utcDay();
  if (meta.day !== today) { meta.day = today; meta.turns = 0; meta.turnIds = []; }
  return meta;
}

/** The room as one participant's UI sees it. */
export function roomStateFor(meta: RoomMeta, participants: Participant[], visitorId: string): RoomState {
  const limit = GUEST_CHAT_LIMITS.messagesDailyLimit;
  const used = meta.day === utcDay() ? meta.turns : 0;
  return {
    code: meta.code,
    title: meta.title,
    surface: meta.surface,
    createdAt: meta.createdAt,
    expiresAt: new Date(expiresAtMs(meta)).toISOString(),
    isHost: meta.hostVisitorId === visitorId,
    participants: participants.map((p) => ({
      name: p.name, isHost: p.visitorId === meta.hostVisitorId, joinedAt: p.joinedAt,
    })),
    maxParticipants: GUEST_ROOM_LIMITS.maxParticipants,
    used,
    remaining: Math.max(limit - used, 0),
    limit,
  };
}
