/**
 * Cross-host workforce state routes — /api/workforce/checkpoint and /api/workforce/inbox (AE-G093)
 *
 * One workforce's checkpoint and agent inbox on the platform, keyed by the AUTHENTICATED tenant + application + environment
 * (the tenant is never taken from the request). Like the memory routes they depend on the application port, never a table.
 * Reads need a tenant role >= viewer; every write needs >= developer (the bar every project and run gate uses): a write here
 * plants state that unattended agents act on. Bodies are capped by `bodyLimit` before they are read.
 *
 * Ownership is last-starter-wins (see `crossHostState.ts`): the owner reads the inbox; any host may post.
 *
 * GET  /checkpoint?applicationId=&environment=          – the latest checkpoint, or 404 when none
 * PUT  /checkpoint?applicationId=&environment=          – save; 409 { generation, ownerHost, lastSaveId } when another host moved it on
 * POST /inbox                                           – post one message (idempotent on deliveryId)
 * GET  /inbox?applicationId=&environment=&agentIds=a,b&ownerHost=&limit=  – per-agent batches; 409 not_owner unless ownerHost owns the checkpoint
 * PUT  /inbox/cursor                                    – advance an agent's cursor (monotonic, clamped); 409 not_owner likewise
 *
 * No cache on the checkpoint read: a workforce loads it once per start, and a stale generation would turn the next save
 * into a spurious conflict, so the read must be the database's answer.
 */
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import type { HonoEnv } from '../../env';
import { TenantRole } from '../../domain/shared/types';
import {
  DEFAULT_INBOX_READ, FIELD_LIMITS, MAX_AGENTS_PER_READ, MAX_INBOX_READ, MAX_PAYLOAD_BYTES, MAX_SNAPSHOT_BYTES, MAX_SUMMARY_CHARS,
  type CrossHostState, type NotOwner, type WorkforceKey,
} from '../../application/workforce/crossHostState';
import { parseBody, parseQuery, z, zLimit, zNonEmptyString } from './requestBody';

const zApp = zNonEmptyString.max(FIELD_LIMITS.applicationId);
const zEnv = zNonEmptyString.max(FIELD_LIMITS.environment);
const zAgentId = zNonEmptyString.max(FIELD_LIMITS.agentId);
const zOwner = zNonEmptyString.max(FIELD_LIMITS.ownerHost);

const ScopeQuery = z.object({ applicationId: zApp, environment: zEnv });
const InboxQuery = ScopeQuery.extend({
  agentIds: z.string().trim().min(1).transform((list) => list.split(',').map((id) => id.trim()).filter(Boolean)).pipe(z.array(zAgentId).min(1).max(MAX_AGENTS_PER_READ)),
  ownerHost: zOwner,
  limit: zLimit(DEFAULT_INBOX_READ, MAX_INBOX_READ),
});
const SaveBody = z.object({
  expectedGeneration: z.number().int().min(0).nullable(),
  snapshotVersion: z.number().int().min(1),
  snapshot: z.record(z.string(), z.unknown()),
  ownerHost: zOwner,
  saveId: zNonEmptyString.max(FIELD_LIMITS.saveId),
  policyFingerprint: z.string().trim().max(FIELD_LIMITS.policyFingerprint).optional(),
});
const PostBody = ScopeQuery.extend({
  deliveryId: zNonEmptyString.max(FIELD_LIMITS.deliveryId),
  fromAgent: zNonEmptyString.max(FIELD_LIMITS.fromAgent),
  event: zNonEmptyString.max(FIELD_LIMITS.event),
  summary: z.string().max(MAX_SUMMARY_CHARS),
  payload: z.unknown().optional(),
  fromRunId: zNonEmptyString.max(FIELD_LIMITS.fromRunId).optional(),
  originHost: zNonEmptyString.max(FIELD_LIMITS.originHost),
});
const CursorBody = ScopeQuery.extend({ agentId: zAgentId, seq: z.number().int().min(0), ownerHost: zOwner });

/** Slack over the largest legitimate part for the envelope (field names, the other fields, JSON punctuation). */
const ENVELOPE_BYTES = 4096;
const capBody = (what: string, maxSize: number) => bodyLimit({
  maxSize: maxSize + ENVELOPE_BYTES,
  onError: (c) => c.json({ error: `${what} is over the limit of ${maxSize} bytes.`, code: 'payload_too_large' }, 413),
});

export function createWorkforceCrossHostRoutes(stateFor: () => CrossHostState): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  const reader = [authMiddleware, requireRole(TenantRole.VIEWER)] as const;
  const writer = [authMiddleware, requireRole(TenantRole.DEVELOPER)] as const;
  const keyOf = (c: Context<HonoEnv>, scope: { applicationId: string; environment: string }): WorkforceKey =>
    ({ tenantId: c.get('tenantId') as number, applicationId: scope.applicationId, environment: scope.environment });
  const notOwner = (c: Context<HonoEnv>, refused: NotOwner) => c.json({ error: 'not_owner', ownerHost: refused.ownerHost }, 409);

  router.get('/checkpoint', ...reader, async (c) => {
    const checkpoint = await stateFor().loadCheckpoint(keyOf(c, parseQuery(c, ScopeQuery)));
    return checkpoint ? c.json(checkpoint) : c.json({ error: 'no checkpoint' }, 404);
  });

  router.put('/checkpoint', ...writer, capBody('The request', MAX_SNAPSHOT_BYTES), async (c) => {
    const key = keyOf(c, parseQuery(c, ScopeQuery));
    const result = await stateFor().saveCheckpoint(key, await parseBody(c, SaveBody));
    return result.ok ? c.json({ generation: result.generation }) : c.json({ error: 'conflict', ...result.conflict }, 409);
  });

  router.post('/inbox', ...writer, capBody('The request', MAX_PAYLOAD_BYTES + MAX_SUMMARY_CHARS * 4), async (c) => {
    const { applicationId, environment, ...post } = await parseBody(c, PostBody);
    const posted = await stateFor().postInbox(keyOf(c, { applicationId, environment }), post);
    return c.json(posted, posted.duplicate ? 200 : 201);
  });

  router.get('/inbox', ...reader, async (c) => {
    const { applicationId, environment, ...read } = parseQuery(c, InboxQuery);
    const answer = await stateFor().readInbox(keyOf(c, { applicationId, environment }), read);
    return answer.ok ? c.json({ batches: answer.batches }) : notOwner(c, answer);
  });

  router.put('/inbox/cursor', ...writer, async (c) => {
    const body = await parseBody(c, CursorBody);
    const answer = await stateFor().advanceCursor(keyOf(c, body), body.agentId, body.seq, body.ownerHost);
    return answer.ok ? c.json({ seq: answer.seq }) : notOwner(c, answer);
  });

  return router;
}
