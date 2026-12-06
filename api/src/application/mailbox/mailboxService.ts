/**
 * Connected mailboxes — persistence, token lifecycle, and the read/send surface.
 *
 * The routes, the canvas inbox, the campaign send engine and the MCP tools all
 * come through here; none of them touch a provider adapter or a token directly.
 * That is what makes the two invariants below enforceable in one place:
 *
 *   1. A TOKEN IS NEVER RETURNED. `MailboxConnectionView` is what every caller
 *      sees, and it carries no secret. The sealed blob is opened only inside
 *      {@link freshMailboxToken} and never leaves this module.
 *   2. A REVOKED GRANT SAYS SO. When a refresh fails with 400/401 the row is
 *      marked `revoked` — a refresh token is rejected permanently once the user
 *      removes consent, and retrying it every batch would turn one revocation
 *      into a stream of identical failures with no signal to reconnect.
 *
 * Sealing uses the shared per-tenant AES-256-GCM credential crypto
 * (`oauthTokenVault`) — the same vault calendar and drive grants use. A mailbox
 * grant can read a company's entire correspondence and send as them, so the
 * blob never leaves this module.
 */

import { and, asc, eq, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { mailboxConnections } from '../../infrastructure/database/schema';
import {
  providerGrantRefresher,
  refreshGrantIfStale,
  sealOAuthTokens,
  unsealOAuthTokens,
} from '../integrations/oauthTokenVault';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { triggerOperation } from '../operations/triggerOperation';
import { isRetryableProviderStatus } from '../shared/campaignDelivery';
import { hasControlCharacter } from '../shared/contactAddress';
import {
  clampMailboxLimit,
  getMailboxProvider,
  isMailboxAuthFailure,
  isMailboxRateLimited,
  MailboxProviderError,
  MAX_ATTACHMENT_BYTES,
  type MailboxAttachment,
  type MailboxAttachmentContent,
  type MailboxMessage,
  type MailboxProvider,
  type MailboxProviderName,
  type MailboxQuery,
  type OutgoingMessage,
} from './mailboxProviders';

/** What every caller outside this module sees. Deliberately carries no token. */
export interface MailboxConnectionView {
  id: number;
  provider: MailboxProviderName;
  accountEmail: string;
  displayName: string;
  status: 'connected' | 'expired' | 'revoked' | string;
  allowSending: boolean;
  lastError: string | null;
  lastSyncedAt: Date | null;
  createdAt: Date;
}

const VIEW_COLUMNS = {
  id: mailboxConnections.id,
  provider: mailboxConnections.provider,
  accountEmail: mailboxConnections.accountEmail,
  displayName: mailboxConnections.displayName,
  status: mailboxConnections.status,
  allowSending: mailboxConnections.allowSending,
  lastError: mailboxConnections.lastError,
  lastSyncedAt: mailboxConnections.lastSyncedAt,
  createdAt: mailboxConnections.createdAt,
} as const;

function toView(row: typeof VIEW_COLUMNS extends never ? never : {
  id: number; provider: string; accountEmail: string; displayName: string;
  status: string; allowSending: boolean; lastError: string | null;
  lastSyncedAt: Date | null; createdAt: Date;
}): MailboxConnectionView {
  return { ...row, provider: row.provider as MailboxProviderName };
}

// ---------------------------------------------------------------------------
// Connection lifecycle
// ---------------------------------------------------------------------------

/**
 * Persist a completed OAuth grant, replacing any previous grant on the same
 * mailbox.
 *
 * The upsert target is the natural key (tenant, user, provider, account), so
 * re-consenting refreshes the grant in place rather than accumulating a row per
 * consent — and, importantly, RESETS `status` to `connected`, which is how a
 * user recovers a revoked mailbox by simply reconnecting it.
 */
export async function saveMailboxConnection(
  db: Db,
  env: Env,
  input: {
    tenantId: number;
    userId: string;
    provider: MailboxProviderName;
    accountEmail: string;
    displayName?: string;
    accessToken: string;
    refreshToken?: string;
    expiresInSeconds?: number;
    scope?: string;
  },
): Promise<MailboxConnectionView> {
  const expiresAtMs = input.expiresInSeconds
    ? Date.now() + input.expiresInSeconds * 1000
    : undefined;
  const sealed = await sealOAuthTokens(env, input.tenantId, {
    accessToken: input.accessToken,
    refreshToken: input.refreshToken,
    expiresAtMs,
    scope: input.scope,
  });

  const [row] = await db
    .insert(mailboxConnections)
    .values({
      tenantId: input.tenantId,
      userId: input.userId,
      provider: input.provider,
      accountEmail: input.accountEmail.toLowerCase(),
      displayName: (input.displayName ?? '').slice(0, 255),
      tokenEnc: sealed.enc,
      tokenIv: sealed.iv,
      expiresAt: expiresAtMs ? new Date(expiresAtMs) : null,
      scope: input.scope ?? '',
      status: 'connected',
      allowSending: false,
      lastError: null,
    })
    .onConflictDoUpdate({
      target: [
        mailboxConnections.tenantId, mailboxConnections.userId,
        mailboxConnections.provider, mailboxConnections.accountEmail,
      ],
      set: {
        tokenEnc: sealed.enc,
        tokenIv: sealed.iv,
        expiresAt: expiresAtMs ? new Date(expiresAtMs) : null,
        scope: input.scope ?? '',
        displayName: (input.displayName ?? '').slice(0, 255),
        // Reconnecting IS the recovery path for a revoked grant.
        status: 'connected',
        lastError: null,
        updatedAt: sql`NOW()`,
      },
    })
    .returning(VIEW_COLUMNS);
  return toView(row!);
}

/** Every mailbox this tenant has connected. Tenant-wide, not per-user: a
 *  campaign is a tenant artifact and must still send after its author is on
 *  holiday. `allowSending` is the per-mailbox opt-out. */
export async function listMailboxConnections(db: Db, tenantId: number): Promise<MailboxConnectionView[]> {
  const rows = await db
    .select(VIEW_COLUMNS)
    .from(mailboxConnections)
    .where(eq(mailboxConnections.tenantId, tenantId))
    .orderBy(asc(mailboxConnections.id));
  return rows.map(toView);
}

export async function getMailboxConnection(
  db: Db,
  tenantId: number,
  connectionId: number,
): Promise<MailboxConnectionView | null> {
  const [row] = await db
    .select(VIEW_COLUMNS)
    .from(mailboxConnections)
    .where(and(eq(mailboxConnections.id, connectionId), eq(mailboxConnections.tenantId, tenantId)))
    .limit(1);
  return row ? toView(row) : null;
}

export async function deleteMailboxConnection(db: Db, tenantId: number, connectionId: number): Promise<void> {
  await db
    .delete(mailboxConnections)
    .where(and(eq(mailboxConnections.id, connectionId), eq(mailboxConnections.tenantId, tenantId)));
}

/** Toggle whether campaigns may send from this mailbox. Reading is unaffected —
 *  a shared inbox can be on the canvas without being a sending identity. */
export async function setMailboxSending(
  db: Db,
  tenantId: number,
  connectionId: number,
  allowSending: boolean,
): Promise<MailboxConnectionView | null> {
  const [row] = await db
    .update(mailboxConnections)
    .set({ allowSending, updatedAt: sql`NOW()` })
    .where(and(eq(mailboxConnections.id, connectionId), eq(mailboxConnections.tenantId, tenantId)))
    .returning(VIEW_COLUMNS);
  return row ? toView(row) : null;
}

// ---------------------------------------------------------------------------
// Token refresh
// ---------------------------------------------------------------------------

export type TokenResult =
  | { ok: true; accessToken: string; provider: MailboxProvider; accountEmail: string }
  | { ok: false; status: 'revoked' | 'expired' | 'unavailable'; error: string };

/**
 * A usable access token for one connection, refreshing first if it is close to
 * expiry. The ONLY place a stored token is decrypted.
 *
 * A refresh that fails with 400/401 is treated as terminal (`revoked`), not
 * retried: providers reject a refresh token permanently once consent is removed,
 * so retrying converts one revocation into a failure per recipient with no
 * signal telling the user to reconnect. Any other failure stays `connected` so a
 * transient provider outage does not disconnect a healthy mailbox.
 */
export async function freshMailboxToken(
  db: Db,
  env: Env,
  tenantId: number,
  connectionId: number,
): Promise<TokenResult> {
  // Mailbox use is when a push subscription is renewed or re-armed: the lazy half of `mailbox-push` (throttled by the operation).
  void triggerOperation(env, undefined, 'mailbox-push', 'lazy');
  const [row] = await db
    .select()
    .from(mailboxConnections)
    .where(and(eq(mailboxConnections.id, connectionId), eq(mailboxConnections.tenantId, tenantId)))
    .limit(1);
  if (!row) return { ok: false, status: 'unavailable', error: 'Mailbox connection not found.' };
  if (row.status === 'revoked') {
    return { ok: false, status: 'revoked', error: 'This mailbox needs to be reconnected.' };
  }

  const provider = getMailboxProvider(row.provider);
  if (!provider) return { ok: false, status: 'unavailable', error: `Unknown mailbox provider "${row.provider}".` };

  const tokens = await unsealOAuthTokens(env, tenantId, row.tokenEnc, row.tokenIv);
  if (!tokens) {
    return { ok: false, status: 'unavailable', error: 'Stored mailbox credentials could not be decrypted.' };
  }

  // The shared lifecycle decides; this function only writes the mailbox row.
  const refresh = await refreshGrantIfStale(tokens, providerGrantRefresher(env, provider));
  if (refresh.ok) {
    if (refresh.refreshed) {
      const next = refresh.tokens;
      const sealed = await sealOAuthTokens(env, tenantId, next);
      await db
        .update(mailboxConnections)
        .set({
          tokenEnc: sealed.enc,
          tokenIv: sealed.iv,
          expiresAt: next.expiresAtMs ? new Date(next.expiresAtMs) : null,
          status: 'connected',
          lastError: null,
          updatedAt: sql`NOW()`,
        })
        .where(and(eq(mailboxConnections.id, connectionId), eq(mailboxConnections.tenantId, tenantId)));
    }
    return { ok: true, accessToken: refresh.tokens.accessToken, provider, accountEmail: row.accountEmail };
  }
  switch (refresh.reason) {
    case 'unconfigured':
      return { ok: false, status: 'unavailable', error: `${provider.label} is not configured on this deployment.` };
    case 'no_refresh_token':
      await markRevoked(db, tenantId, connectionId, 'No refresh token stored — reconnect this mailbox.');
      return { ok: false, status: 'revoked', error: 'No refresh token stored — reconnect this mailbox.' };
    case 'revoked':
      await markRevoked(db, tenantId, connectionId, refresh.message);
      return { ok: false, status: 'revoked', error: 'This mailbox needs to be reconnected.' };
    case 'failed':
      await db
        .update(mailboxConnections)
        .set({ lastError: refresh.message.slice(0, 1_000), updatedAt: sql`NOW()` })
        .where(and(eq(mailboxConnections.id, connectionId), eq(mailboxConnections.tenantId, tenantId)));
      reportCaughtError(refresh.error, { source: 'application/mailbox/mailboxService.ts', operation: 'freshMailboxToken' });
      return { ok: false, status: 'expired', error: refresh.message };
  }
}

async function markRevoked(db: Db, tenantId: number, connectionId: number, error: string): Promise<void> {
  await db
    .update(mailboxConnections)
    .set({ status: 'revoked', lastError: error.slice(0, 1_000), updatedAt: sql`NOW()` })
    .where(and(eq(mailboxConnections.id, connectionId), eq(mailboxConnections.tenantId, tenantId)));
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export type MailboxReadResult =
  | { ok: true; messages: MailboxMessage[]; accountEmail: string; provider: MailboxProviderName }
  | { ok: false; status: 400 | 404 | 409 | 502; error: string };

/**
 * Read a connected mailbox.
 *
 * `lastSyncedAt` is stamped on success so the UI can say when the tile it is
 * showing was actually true — an inbox tile with no freshness marker is a
 * screenshot pretending to be live.
 */
export async function readMailbox(
  db: Db,
  env: Env,
  tenantId: number,
  connectionId: number,
  query: MailboxQuery,
): Promise<MailboxReadResult> {
  const token = await freshMailboxToken(db, env, tenantId, connectionId);
  if (!token.ok) {
    return { ok: false, status: token.status === 'unavailable' ? 404 : 409, error: token.error };
  }
  try {
    const messages = await token.provider.listMessages(token.accessToken, {
      ...query,
      limit: clampMailboxLimit(query.limit),
    });
    await db
      .update(mailboxConnections)
      .set({ lastSyncedAt: sql`NOW()`, lastError: null })
      .where(and(eq(mailboxConnections.id, connectionId), eq(mailboxConnections.tenantId, tenantId)));
    return { ok: true, messages, accountEmail: token.accountEmail, provider: token.provider.name };
  } catch (error) {
    return failedRead(db, tenantId, connectionId, error);
  }
}

export type MailboxMessageResult =
  | { ok: true; message: MailboxMessage }
  | { ok: false; status: 404 | 409 | 502; error: string };

export async function readMailboxMessage(
  db: Db,
  env: Env,
  tenantId: number,
  connectionId: number,
  messageId: string,
): Promise<MailboxMessageResult> {
  const token = await freshMailboxToken(db, env, tenantId, connectionId);
  if (!token.ok) {
    return { ok: false, status: token.status === 'unavailable' ? 404 : 409, error: token.error };
  }
  try {
    const message = await token.provider.getMessage(token.accessToken, messageId);
    if (!message) return { ok: false, status: 404, error: 'Message not found in this mailbox.' };
    return { ok: true, message };
  } catch (error) {
    const failed = await failedRead(db, tenantId, connectionId, error);
    return failed as { ok: false; status: 404 | 409 | 502; error: string };
  }
}

export type MailboxAttachmentsResult =
  | { ok: true; attachments: MailboxAttachment[] }
  | { ok: false; status: 404 | 409 | 502; error: string };

/**
 * What is attached to one message. Metadata only.
 *
 * Deliberately NOT cached, for the same reason `readAdInsights` is not: a listing
 * is one upstream call, and the thing a cache would protect against here — a
 * person opening the same message twice — is not a load problem. What it WOULD
 * introduce is a stale attachment id, and a stale id is a download that 404s on a
 * file the person can see in the list.
 */
export async function listMailboxAttachments(
  db: Db,
  env: Env,
  tenantId: number,
  connectionId: number,
  messageId: string,
): Promise<MailboxAttachmentsResult> {
  const token = await freshMailboxToken(db, env, tenantId, connectionId);
  if (!token.ok) {
    return { ok: false, status: token.status === 'unavailable' ? 404 : 409, error: token.error };
  }
  try {
    return { ok: true, attachments: await token.provider.listAttachments(token.accessToken, messageId) };
  } catch (error) {
    return await failedRead(db, tenantId, connectionId, error) as MailboxAttachmentsResult;
  }
}

export type MailboxAttachmentResult =
  | { ok: true; attachment: MailboxAttachmentContent }
  | { ok: false; status: 404 | 409 | 413 | 415 | 502; error: string };

/**
 * One attachment's bytes.
 *
 * The two REFUSALS this can return are the interesting part, and they are
 * deliberately distinct from a generic failure:
 *
 *   413 — the file is over {@link MAX_ATTACHMENT_BYTES}. A Worker holds the whole
 *         body in memory to re-serve it, so this is a hard limit rather than a
 *         policy, and the message names the size and tells the person to open it
 *         in their mail client instead.
 *   415 — a Graph "reference attachment", which is a LINK to a cloud file and has
 *         no bytes at all. Named, because "download failed" would send somebody
 *         looking for a network problem that does not exist.
 *
 * Both come up through `MailboxProviderError`'s status rather than being
 * re-derived here, so the adapter that knows why stays the thing that says so.
 */
export async function readMailboxAttachment(
  db: Db,
  env: Env,
  tenantId: number,
  connectionId: number,
  messageId: string,
  attachmentId: string,
): Promise<MailboxAttachmentResult> {
  const token = await freshMailboxToken(db, env, tenantId, connectionId);
  if (!token.ok) {
    return { ok: false, status: token.status === 'unavailable' ? 404 : 409, error: token.error };
  }
  try {
    const attachment = await token.provider.readAttachment(
      token.accessToken, messageId, attachmentId, MAX_ATTACHMENT_BYTES,
    );
    if (!attachment) return { ok: false, status: 404, error: 'That attachment is not on this message.' };
    return { ok: true, attachment };
  } catch (error) {
    // A refusal the ADAPTER made is passed through as itself. Routing it via
    // `failedRead` would rewrite "this file is 40 MB" into a 502 and, worse,
    // stamp `last_error` on a mailbox that is working perfectly.
    if (error instanceof MailboxProviderError && (error.status === 413 || error.status === 415)) {
      return { ok: false, status: error.status, error: error.message };
    }
    return await failedRead(db, tenantId, connectionId, error) as MailboxAttachmentResult;
  }
}

/** Shared failure handling: an auth failure ({@link isMailboxAuthFailure}) from the provider AFTER a
 *  successful refresh means consent was withdrawn between the two calls, so the row is revoked here
 *  too rather than looking healthy while failing every read. A rate-limit 403 is NOT that: it is
 *  recorded like any other failed read and the mailbox stays connected. */
async function failedRead(
  db: Db,
  tenantId: number,
  connectionId: number,
  error: unknown,
): Promise<{ ok: false; status: 409 | 502; error: string }> {
  const message = error instanceof Error ? error.message : 'Mailbox read failed';
  if (error instanceof MailboxProviderError && isMailboxAuthFailure(error)) {
    await markRevoked(db, tenantId, connectionId, message);
    return { ok: false, status: 409, error: 'This mailbox needs to be reconnected.' };
  }
  await db
    .update(mailboxConnections)
    .set({ lastError: message.slice(0, 1_000), updatedAt: sql`NOW()` })
    .where(and(eq(mailboxConnections.id, connectionId), eq(mailboxConnections.tenantId, tenantId)));
  reportCaughtError(error, { source: 'application/mailbox/mailboxService.ts', operation: 'readMailbox' });
  return { ok: false, status: 502, error: message };
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

export type MailboxSendResult =
  | { ok: true; id: string; accountEmail: string }
  | {
    ok: false;
    /** 400: the message itself was refused before any provider call (a control character in an
     *  address): this recipient's problem, not the connection's and not the provider's. */
    status: 400 | 404 | 409 | 502;
    error: string;
    retryable: boolean;
    providerUnavailable?: boolean;
    /** True only when the message DEFINITELY was not delivered (a throttle answer, the token
     *  endpoint being down), so the campaign engine may retry without spending an attempt. Never
     *  set for no answer at all or a 5xx: those may have been delivered. */
    undelivered?: boolean;
  };

/** The message fields an adapter writes into a header as-is, in the order they are checked. The
 *  subject is not one of them: the adapters encode it (`encodeHeaderValue` for Gmail, JSON for
 *  Graph), so a line break in it cannot add a header, and refusing it would fail a whole audience
 *  over a trailing newline. */
const HEADER_FIELDS = ['to', 'replyTo'] as const;
const HEADER_FIELD_LABELS: Record<typeof HEADER_FIELDS[number], string> = {
  to: 'recipient',
  replyTo: 'reply-to address',
};

/**
 * Send one message from a connected mailbox.
 *
 * `retryable` is the contract with the campaign engine: a revoked grant must
 * stop the whole campaign (every subsequent recipient would fail identically),
 * whereas a transient provider error should fail just that recipient and leave
 * the rest of the batch to run.
 *
 * `providerUnavailable` is set when the PROVIDER is the problem rather than the message: no answer
 * at all, a 429, a 5xx, a rate-limit 403, or the token endpoint being down. The batch stops on it
 * instead of spending an attempt on every remaining row.
 *
 * `undelivered` is set only when the message definitely did not go out (a throttle answer, the token
 * endpoint being down), so the campaign engine does not spend an attempt on it.
 *
 * This is the one chokepoint every mailbox send goes through (by hand, agent tool, campaign,
 * sequence), so it is also where a header-injection attempt is refused: `to` and `replyTo` are
 * written into message headers verbatim, and a control character in either (a CR or LF adds a
 * header, such as a hidden Bcc) is refused with a 400 BEFORE the token is refreshed or the provider
 * is called. The subject is encoded by the adapters and is not refused.
 */
export async function sendFromMailbox(
  db: Db,
  env: Env,
  tenantId: number,
  connectionId: number,
  message: OutgoingMessage,
): Promise<MailboxSendResult> {
  const unsafeField = HEADER_FIELDS.find((field) => hasControlCharacter(message[field] ?? ''));
  if (unsafeField) {
    return {
      ok: false,
      status: 400,
      error: `The ${HEADER_FIELD_LABELS[unsafeField]} contains a control character (such as a line break), so the message was not sent.`,
      retryable: false,
    };
  }
  const token = await freshMailboxToken(db, env, tenantId, connectionId);
  if (!token.ok) {
    return {
      ok: false,
      status: token.status === 'unavailable' ? 404 : 409,
      error: token.error,
      retryable: token.status === 'expired',
      // The token endpoint being down (`expired`) is the provider's outage, not this recipient's.
      // Nothing was sent: the token was never obtained.
      ...(token.status === 'expired' ? { providerUnavailable: true, undelivered: true } : {}),
    };
  }
  try {
    const sent = await token.provider.sendMessage(token.accessToken, message);
    return { ok: true, id: sent.id, accountEmail: token.accountEmail };
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Mailbox send failed';
    // Anything that is not a `MailboxProviderError` never got an answer from the provider (a
    // network error, a timeout): status 0, which is retryable like a 429 or a 5xx.
    const status = error instanceof MailboxProviderError ? error.status : 0;
    if (error instanceof MailboxProviderError && isMailboxAuthFailure(error)) {
      await markRevoked(db, tenantId, connectionId, detail);
      return { ok: false, status: 409, error: 'This mailbox needs to be reconnected.', retryable: false };
    }
    reportCaughtError(error, { source: 'application/mailbox/mailboxService.ts', operation: 'sendFromMailbox' });
    // A throttled or down provider (and a rate-limit 403, which Gmail uses for a quota hit) is
    // retryable AND stops the batch; any other failure is about this one message.
    const rateLimited = error instanceof MailboxProviderError && isMailboxRateLimited(error);
    const providerUnavailable = isRetryableProviderStatus(status) || rateLimited;
    return {
      ok: false,
      status: 502,
      error: detail,
      retryable: providerUnavailable,
      ...(providerUnavailable ? { providerUnavailable: true } : {}),
      // A throttle answer means the provider refused the message; no answer or a 5xx may have delivered it.
      ...(rateLimited ? { undelivered: true } : {}),
    };
  }
}

/** Update read/unread state in the provider; no local shadow can drift. */
export async function setMailboxMessageRead(
  db: Db, env: Env, tenantId: number, connectionId: number, messageId: string, read: boolean,
): Promise<{ ok: true } | { ok: false; status: 404 | 409 | 502 | 503; error: string }> {
  const token = await freshMailboxToken(db, env, tenantId, connectionId);
  if (!token.ok) return { ok: false, status: token.status === 'revoked' ? 409 : 503, error: token.error };
  try {
    await token.provider.setRead(token.accessToken, messageId, read);
    return { ok: true };
  } catch (error) {
    if (error instanceof MailboxProviderError) return { ok: false, status: error.status === 404 ? 404 : 502, error: error.message };
    reportCaughtError(error, { source: 'application/mailbox/mailboxService.ts', operation: 'setMailboxMessageRead' });
    return { ok: false, status: 503, error: 'The mailbox provider could not update this message.' };
  }
}

// ---------------------------------------------------------------------------
// Triage — "evaluate these emails"
// ---------------------------------------------------------------------------

/**
 * The compact projection handed to a model when it is asked to evaluate an inbox.
 *
 * Bodies are truncated hard: the Brain re-sends its whole transcript every turn,
 * and 25 full marketing emails is tens of thousands of tokens that push the real
 * conversation out of the window. A model that needs one message in full asks for
 * it by id via `mailbox.get_message`.
 */
export const TRIAGE_BODY_CHARS = 600;

export interface TriageMessage {
  id: string;
  from: string;
  fromName: string;
  subject: string;
  receivedAtISO: string;
  unread: boolean;
  hasAttachments: boolean;
  excerpt: string;
}

export function toTriageMessages(messages: MailboxMessage[]): TriageMessage[] {
  return messages.map((m) => ({
    id: m.id,
    from: m.from,
    fromName: m.fromName,
    subject: m.subject,
    receivedAtISO: m.receivedAtISO,
    unread: m.unread,
    hasAttachments: m.hasAttachments,
    excerpt: (m.bodyText || m.snippet).slice(0, TRIAGE_BODY_CHARS),
  }));
}

/**
 * Resolve which mailbox a caller meant.
 *
 * Callers routinely name a mailbox by ADDRESS ("send it from hello@acme.com")
 * rather than by id, and an agent has no id to hand. Falling back to the single
 * sendable mailbox when there is exactly one is what makes "send from my mailbox"
 * work without a disambiguation round-trip; two mailboxes and no name is an
 * ambiguity the caller has to resolve, not one to guess at.
 */
export async function resolveMailbox(
  db: Db,
  tenantId: number,
  ref: { connectionId?: number | null; accountEmail?: string | null },
  opts: { forSending?: boolean } = {},
): Promise<{ ok: true; connection: MailboxConnectionView } | { ok: false; error: string }> {
  const all = await listMailboxConnections(db, tenantId);
  const usable = opts.forSending
    ? all.filter((c) => c.allowSending && c.status === 'connected')
    : all.filter((c) => c.status !== 'revoked');

  if (ref.connectionId != null) {
    const match = all.find((c) => c.id === ref.connectionId);
    if (!match) return { ok: false, error: 'That mailbox is not connected to this workspace.' };
    if (opts.forSending && !match.allowSending) {
      return { ok: false, error: `Sending is turned off for ${match.accountEmail}.` };
    }
    return { ok: true, connection: match };
  }

  const email = ref.accountEmail?.trim().toLowerCase();
  if (email) {
    const match = usable.find((c) => c.accountEmail === email);
    if (!match) return { ok: false, error: `No connected mailbox for ${email}.` };
    return { ok: true, connection: match };
  }

  if (usable.length === 1) return { ok: true, connection: usable[0]! };
  if (usable.length === 0) {
    return {
      ok: false,
      error: opts.forSending
        ? 'No mailbox is connected and enabled for sending. Connect one in Growth → Mailboxes.'
        : 'No mailbox is connected. Connect one in Growth → Mailboxes.',
    };
  }
  return {
    ok: false,
    error: `Several mailboxes are connected (${usable.map((c) => c.accountEmail).join(', ')}). Name which one to use.`,
  };
}
