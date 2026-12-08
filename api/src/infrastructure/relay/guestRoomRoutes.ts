import { readJsonBody } from '../../domain/shared/json';
import { GUEST_CHAT_LIMITS, GUEST_ROOM_LIMITS } from '../../domain/tenant/guestLimits';
import { clean, roomStateFor, rollDay, utcDay, type Channel, type RoomMeta } from './guestRoomModel';
import type { GuestRoomStore } from './guestRoomStore';

/** What the room's internal HTTP routes need from the DO that owns the sockets. */
export interface GuestRoomRouteContext {
  store: GuestRoomStore;
  /** The live room, or null when it was never opened / has expired (storage wiped). */
  live(): Promise<RoomMeta | null>;
  broadcast(channel: Channel, data: string, except: WebSocket | null): void;
  /** Someone joined/left via HTTP — refresh both channels' participant lists. */
  broadcastRoster(): void;
}

const roomGone = () => Response.json({ error: 'room_gone' }, { status: 410 });

async function body<T>(request: Request): Promise<T> {
  return (await readJsonBody<T>(request)) ?? ({} as T);
}

/** Dispatch one internal HTTP call (from the Worker / gateway) to its handler. */
export async function handleGuestRoomHttp(path: string, request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  switch (path) {
    case '/open':   return handleOpen(request, ctx);
    case '/join':   return handleJoin(request, ctx);
    case '/state':  return handleState(request, ctx);
    case '/turn':   return handleTurn(request, ctx);
    case '/messages': return request.method === 'POST' ? handleAppend(request, ctx) : handleMessages(ctx);
    case '/title':  return handleTitle(request, ctx);
    case '/leave':  return handleLeave(request, ctx);
    case '/claim':  return handleClaim(request, ctx);
    case '/canvas': return request.method === 'POST' ? handlePutCanvas(request, ctx) : handleGetCanvas(ctx);
    default:        return new Response('Not found', { status: 404 });
  }
}

/** Create the room if it does not exist yet, then admit the caller as host. */
async function handleOpen(request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  const { code, visitorId, name, title, surface } = await body<{ code?: string; visitorId?: string; name?: string; title?: string; surface?: string }>(request);
  if (!code || !visitorId) return Response.json({ error: 'code and visitorId are required' }, { status: 400 });
  let meta = await ctx.live();
  if (!meta) {
    meta = {
      code,
      title: clean(title, 120) || 'Guest session',
      surface: surface === 'canvas' ? 'canvas' : 'chat',
      createdAt: new Date().toISOString(),
      hostVisitorId: visitorId,
      day: utcDay(),
      turns: 0,
      turnIds: [],
    };
    await ctx.store.create(meta);
  }
  return admitAndAnswer(ctx, meta, visitorId, name);
}

async function handleJoin(request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  const { visitorId, name } = await body<{ visitorId?: string; name?: string }>(request);
  if (!visitorId) return Response.json({ error: 'visitorId is required' }, { status: 400 });
  const meta = await ctx.live();
  if (!meta) return roomGone();
  return admitAndAnswer(ctx, meta, visitorId, name);
}

/** Admit the visitor (or refuse a full room), tell everyone, and answer the room's state — the tail of /open and /join. */
async function admitAndAnswer(ctx: GuestRoomRouteContext, meta: RoomMeta, visitorId: string, name: string | undefined): Promise<Response> {
  if (!(await ctx.store.admit(visitorId, clean(name, 40)))) {
    return Response.json({ error: 'room_full' }, { status: 409 });
  }
  ctx.broadcastRoster();
  return Response.json({ state: roomStateFor(meta, ctx.store.participants, visitorId) });
}

async function handleState(request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  const visitorId = new URL(request.url).searchParams.get('visitorId') ?? '';
  const meta = await ctx.live();
  if (!meta) return roomGone();
  return Response.json({ state: roomStateFor(meta, ctx.store.participants, visitorId) });
}

async function handleTitle(request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  const { title } = await body<{ title?: string }>(request);
  const meta = await ctx.live();
  if (!meta) return roomGone();
  const next = clean(title, 120);
  if (next) {
    meta.title = next;
    await ctx.store.saveMeta(meta);
    ctx.broadcast('chat', JSON.stringify({ type: 'room', title: next }), null);
  }
  return Response.json({ ok: true });
}

async function handleLeave(request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  const { visitorId } = await body<{ visitorId?: string }>(request);
  const meta = await ctx.live();
  if (!meta || !visitorId) return Response.json({ ok: true });
  await ctx.store.remove(visitorId);
  ctx.broadcastRoster();
  return Response.json({ ok: true });
}

/**
 * Hand this room's transcript to a participant who has just created an account,
 * so the work survives the room instead of expiring with it.
 *
 * Membership is checked HERE, against the persisted roster, because the caller
 * arrives holding a tenant JWT — which proves who they are now, not that they
 * were ever in this room. Claiming is once per visitor and recorded, so a
 * repeated sign-in cannot fork the same conversation into a second chat; the
 * room itself is left alone, since other people may still be talking in it.
 */
async function handleClaim(request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  const { visitorId } = await body<{ visitorId?: string }>(request);
  const meta = await ctx.live();
  if (!meta) return roomGone();
  const { store } = ctx;
  if (!visitorId || !store.participants.some((p) => p.visitorId === visitorId)) {
    return Response.json({ error: 'not_a_member' }, { status: 403 });
  }
  if (store.claimedBy.includes(visitorId)) {
    return Response.json({ alreadyClaimed: true, title: meta.title, messages: [] });
  }
  await store.markClaimed(visitorId);
  return Response.json({ alreadyClaimed: false, title: meta.title, messages: store.messages });
}

/**
 * Check (and optionally charge) ONE turn against the room's combined allowance.
 * `commit:false` is the pre-flight the gateway runs before dispatching, so a
 * vendor failure never burns a turn; `commit:true` runs once an upstream has
 * accepted the request. Charging is idempotent per `turnId`, so the tool-loop
 * continuations of one user submit cost one turn, not one per model call.
 */
async function handleTurn(request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  const { turnId, commit } = await body<{ turnId?: string; commit?: boolean }>(request);
  const live = await ctx.live();
  if (!live) return roomGone();
  const meta = rollDay(live);
  const limit = GUEST_CHAT_LIMITS.messagesDailyLimit;
  const id = clean(turnId, 128);

  if (id && meta.turnIds.includes(id)) {
    return Response.json({ allowed: true, alreadyConsumed: true, used: meta.turns, remaining: Math.max(limit - meta.turns, 0), limit });
  }
  if (meta.turns >= limit) {
    await ctx.store.saveMeta(meta);
    return Response.json({ allowed: false, reason: 'room', used: meta.turns, remaining: 0, limit });
  }
  if (commit) {
    meta.turns += 1;
    if (id) meta.turnIds = [...meta.turnIds.slice(-39), id];
  }
  await ctx.store.saveMeta(meta);
  const remaining = Math.max(limit - meta.turns, 0);
  if (commit) ctx.broadcast('chat', JSON.stringify({ type: 'turns', used: meta.turns, remaining, limit }), null);
  return Response.json({ allowed: true, alreadyConsumed: false, used: meta.turns, remaining, limit });
}

async function handleMessages(ctx: GuestRoomRouteContext): Promise<Response> {
  const meta = await ctx.live();
  if (!meta) return roomGone();
  return Response.json({ messages: ctx.store.messages });
}

/** Append one or more transcript messages, then tell every chat peer to refetch. */
async function handleAppend(request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  const { messages } = await body<{ messages?: Array<{ role?: string; content?: string; metadata?: string | null }> }>(request);
  const meta = await ctx.live();
  if (!meta) return roomGone();
  if (!Array.isArray(messages) || messages.length === 0) return Response.json({ created: [] });
  const created = await ctx.store.append(messages);
  ctx.broadcast('chat', JSON.stringify({ type: 'changed' }), null);
  return Response.json({ created });
}

/**
 * The Creation Canvas board everyone in the room is editing, stored as one
 * opaque serialized snapshot.
 *
 * Deliberately last-writer-wins rather than a CRDT: this is a free, short-lived,
 * ≤8-person session, and the alternative is an operational-transform stack whose
 * failure modes are far worse than "the person who moved a card most recently
 * won". Writers debounce and relay a `canvas` frame over their own socket, so
 * peers pull the new snapshot; this slot exists so a LATE joiner sees the board
 * at all, which a relay-only design could never give them.
 */
async function handleGetCanvas(ctx: GuestRoomRouteContext): Promise<Response> {
  const meta = await ctx.live();
  if (!meta) return roomGone();
  const stored = await ctx.store.getCanvas();
  return Response.json({ snapshot: stored?.snapshot ?? null, updatedAt: stored?.updatedAt ?? null });
}

async function handlePutCanvas(request: Request, ctx: GuestRoomRouteContext): Promise<Response> {
  const { snapshot } = await body<{ snapshot?: string }>(request);
  const meta = await ctx.live();
  if (!meta) return roomGone();
  if (typeof snapshot !== 'string') return Response.json({ error: 'snapshot must be a string' }, { status: 400 });
  // A board that has outgrown the slot must SAY so. Silently dropping the write
  // would leave everyone editing happily while late joiners load a stale board
  // and nobody is told the session stopped syncing.
  if (snapshot.length > GUEST_ROOM_LIMITS.maxCanvasChars) {
    return Response.json({ stored: false, reason: 'too_large', limit: GUEST_ROOM_LIMITS.maxCanvasChars });
  }
  await ctx.store.putCanvas(snapshot);
  return Response.json({ stored: true });
}
