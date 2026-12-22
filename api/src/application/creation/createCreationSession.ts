/**
 * CREATE A BOARD — the use case behind `POST /api/creation-sessions` (`presentation/routes/creationSessions/createSessionRoute.ts`).
 * The route parses the body and maps the outcome to HTTP; every read and write is here:
 *  - an idempotency key replays the board it already made (and wins a race against a concurrent duplicate);
 *  - the caller's quota gate decides whether a new board may be made at all;
 *  - linked projects must be the tenant's; a `roomDesign` must be an object (`roomDesignSeed.ts`);
 *  - the board starts with the projects' cards, the prompt's chat card and, to sell a room, ONE room card;
 *  - everything commits in ONE batch through the board-creation primitive (`newCreationSessionStatements`).
 */
import { and, eq, inArray } from 'drizzle-orm';
import {
  creationSessionClaims, creationSessionObjects, creationSessionProjectLinks, creationSessionTimeline, creationSessions, projects,
} from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import type { CreationSessionQuota } from '../../domain/tenant/creationSessionQuota';
import { newCreationSessionStatements, type GraphConnectionInput, type GraphObjectInput } from './creationGraphWriter';
import { hasRoomDesign, roomDesignSeedObject } from './roomDesignSeed';

export interface CreateCreationSessionInput {
  tenantId: number;
  segmentId: string | null;
  userId: string;
  /** Already cleaned by the caller (never empty, ≤ 255). */
  title: string;
  /** The raw title the caller sent, named on a seeded room card. */
  requestedTitle?: string | undefined;
  description?: string | undefined;
  /** Trimmed, ≤ 20 000 characters; '' when none. */
  initialPrompt: string;
  projectIds?: readonly number[] | undefined;
  /** Present ⇒ seed ONE room card from it (`roomDesignSeed.ts`). */
  roomDesign?: unknown;
  /** The `Idempotency-Key`, '' when none. */
  requestKey: string;
}

export interface CreatedSession {
  id: string;
  title: string;
  revision: number;
}

export type CreateCreationSessionResult =
  | { kind: 'created'; session: CreatedSession; roomObjectId?: string }
  | { kind: 'replayed'; session: CreatedSession; roomObjectId?: string }
  | { kind: 'quota'; quota: CreationSessionQuota }
  | { kind: 'projects-missing' }
  | { kind: 'invalid-room' };

export interface CreateCreationSessionDeps {
  db: Db;
  /** The tenant's creation-session quota (the router's plan reader). */
  quota(): Promise<CreationSessionQuota>;
  newId?: () => string;
  now?: () => Date;
}

/** The board this request key already made, if any (an idempotent replay, or the winner of a race). */
async function claimedSession(db: Db, userId: string, requestClaimId: string): Promise<CreatedSession | undefined> {
  const [prior] = await db.select({ id: creationSessions.id, title: creationSessions.title, revision: creationSessions.canvasRevision })
    .from(creationSessionClaims).innerJoin(creationSessions, eq(creationSessions.id, creationSessionClaims.serverSessionId))
    .where(and(eq(creationSessionClaims.userId, userId), eq(creationSessionClaims.clientSessionId, requestClaimId))).limit(1);
  return prior;
}

/**
 * A replayed sale's room card: the replayed board's ONE `room` object, so a second Sell of the same design (same idempotency key)
 * answers the same card to list. Two or more rooms ⇒ none (that board was not made by a sale).
 */
async function replayedRoomObjectId(db: Db, sessionId: string): Promise<string | undefined> {
  const rooms = await db.select({ id: creationSessionObjects.id }).from(creationSessionObjects)
    .where(and(eq(creationSessionObjects.sessionId, sessionId), eq(creationSessionObjects.kind, 'room'))).limit(2);
  return rooms.length === 1 ? rooms[0]!.id : undefined;
}

async function replay(db: Db, session: CreatedSession, wantsRoom: boolean): Promise<CreateCreationSessionResult> {
  const roomObjectId = wantsRoom ? await replayedRoomObjectId(db, session.id) : undefined;
  return { kind: 'replayed', session, ...(roomObjectId && { roomObjectId }) };
}

export async function createCreationSession(deps: CreateCreationSessionDeps, input: CreateCreationSessionInput): Promise<CreateCreationSessionResult> {
  const { db } = deps;
  const newId = deps.newId ?? (() => crypto.randomUUID());
  const now = deps.now ?? (() => new Date());
  const { tenantId, segmentId, userId, initialPrompt, requestKey } = input;
  const requestClaimId = requestKey ? `request:${requestKey}` : '';
  const wantsRoom = input.roomDesign !== undefined;
  if (requestClaimId) {
    const prior = await claimedSession(db, userId, requestClaimId);
    if (prior) return replay(db, prior, wantsRoom);
  }
  // A body that cannot be a room is refused before any quota or project read.
  if (wantsRoom && !hasRoomDesign(input.roomDesign)) return { kind: 'invalid-room' };
  const quota = await deps.quota();
  if (!quota.allowed) return { kind: 'quota', quota };
  const sessionId = newId();
  const projectIds = [...new Set((input.projectIds ?? []).filter((id) => Number.isInteger(id) && id > 0))].slice(0, 20);
  const validProjects = projectIds.length
    ? await db.select({ id: projects.id, name: projects.name }).from(projects).where(and(eq(projects.tenantId, tenantId), inArray(projects.id, projectIds)))
    : [];
  if (validProjects.length !== projectIds.length) return { kind: 'projects-missing' };

  const objectRows: Array<typeof creationSessionObjects.$inferInsert> = [];
  validProjects.forEach((project, index) => objectRows.push({
    id: newId(), sessionId, kind: 'project', resourceType: 'project', resourceId: String(project.id),
    canvasData: { x: 120 + index * 360, y: 100, w: 300, h: 220 }, content: { title: project.name }, createdBy: userId, updatedBy: userId,
  }));
  if (initialPrompt) {
    objectRows.push({
      id: newId(), sessionId, kind: 'chat', resourceType: null, resourceId: null,
      canvasData: { x: 120, y: validProjects.length ? 380 : 100, w: 320, h: 300 },
      content: { kind: 'chat', title: 'Brain', subtitle: initialPrompt, messages: [{ role: 'user', content: initialPrompt, createdAt: now().toISOString() }] },
      createdBy: userId, updatedBy: userId,
    });
    // NOTHING is pre-seeded from the WORDING of the prompt — no empty `website` "AI
    // draft" for "a todo web app", no workflow for "campaign", no dataset + dashboard for
    // "chart". The browser removed exactly this from the local starter
    // (`localCanvasStore.createLocalCreationSession`) because an empty shell beside the
    // chat FAILED THE TURN: the Brain read it as work already done and edited a card
    // nobody wanted instead of answering. The server kept it, so the same prompt landed
    // on two different boards depending on whether the person was signed in. The chat
    // and the `initial:` timeline row below are the whole starter; the first turn does
    // the rest.
  }
  // A room to sell (the VS Code World's Sell): the board starts with that ONE room card, written by the same primitive below.
  // It stands beside the cards already seeded (one column per card), never on top of the chat.
  const roomObject = wantsRoom
    ? roomDesignSeedObject(input.roomDesign, { id: newId(), title: input.requestedTitle, now: now(), column: objectRows.length })
    : null;
  if (roomObject) objectRows.push({ ...roomObject, sessionId, createdBy: userId, updatedBy: userId });

  const objects = objectRows.map((object) => ({
    id: object.id, kind: object.kind, resourceType: object.resourceType, resourceId: object.resourceId, canvasData: object.canvasData, content: object.content,
  })) as GraphObjectInput[];
  // Nothing connects at creation: project cards and the chat stand alone until the first turn.
  const connections: GraphConnectionInput[] = [];
  const statements: unknown[] = newCreationSessionStatements(db, {
    sessionId, tenantId, segmentId,
    title: input.title,
    objects,
    connections,
    authorUserId: userId,
    eventType: 'session.created',
    eventPayload: { initialPrompt: !!initialPrompt, projectIds: validProjects.map((project) => project.id) },
    idempotencyKey: requestKey || null,
    columns: { description: typeof input.description === 'string' ? input.description.slice(0, 2_000) : null },
  }).map((write) => write.statement);
  if (requestClaimId) statements.push(db.insert(creationSessionClaims).values({ userId, clientSessionId: requestClaimId, serverSessionId: sessionId }));
  if (validProjects.length) statements.push(db.insert(creationSessionProjectLinks).values(validProjects.map((project) => ({ sessionId, projectId: project.id, addedBy: userId }))));
  if (initialPrompt) statements.push(db.insert(creationSessionTimeline).values({ sessionId, clientMessageId: `initial:${requestKey || sessionId}`, messageRole: 'user', body: initialPrompt, createdBy: userId }));
  try {
    await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  } catch (error) {
    if (requestClaimId) {
      const raced = await claimedSession(db, userId, requestClaimId);
      if (raced) return replay(db, raced, wantsRoom);
    }
    throw error;
  }
  return {
    kind: 'created',
    session: { id: sessionId, title: input.title, revision: 1 },
    ...(roomObject && { roomObjectId: roomObject.id }),
  };
}
