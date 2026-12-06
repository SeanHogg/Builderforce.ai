/**
 * Digest broadcast - the ONE loop that mails a digest to the whole verified audience.
 * Extracted from `releaseDigest.ts` so the weekly release digest and the Daily AI Brief
 * share the same audience paging, batching, pacing, per-run cap and resume, instead of each
 * keeping a copy.
 *
 * HOW THE AUDIENCE IS WALKED
 * The audience is paged by KEYSET (`users.id > cursor ORDER BY id`) and the cursor is persisted
 * on a `release_digest_runs` row after every batch. So:
 *
 *   - memory and query cost are bounded by the page size, not the user base;
 *   - a Worker eviction mid-send RESUMES: the next invocation carrying the same `runKey` finds
 *     the open run, reads its cursor and continues (no re-mailing of those already sent);
 *   - a run stops at its per-invocation ceiling (`maxSends`, default `BATCH_SIZES['release-digest']`) and stays
 *     `running`, so a large audience is drained across invocations instead of blowing the Resend
 *     rate window or the Worker CPU / subrequest budget.
 *
 * OPTIONAL CALLER LIMITS (the Daily AI Brief, which runs inside a free tier):
 *   - `maxSends`: the per-invocation ceiling, counted in recipients;
 *   - `totalSendCap`: a ceiling on the run's CUMULATIVE sent + failed across invocations (a suppressed
 *     recipient costs no send). Reaching it closes the run and calls `onCapReached` - the day's budget is
 *     spent, the rest of the audience is not owed this content;
 *   - `startAfterUserId`: where a NEW run starts. The walk goes after that id to the end, then wraps to the
 *     start and stops at that id, so a capped daily send rotates fairly through the audience.
 *
 * Only a run that reaches the END of the audience calls `onComplete` (stamping `emailed_at`
 * for notes / issues) and closes its row. A partial run leaves the content unsent, which is
 * what keeps "resume" and "at-least-once" from contradicting each other.
 *
 * Per-recipient consent is NOT decided here: the caller's `sendToRecipient` goes through
 * `sendLifecycleEmail`, which reads the cached `email_preferences` record.
 */

import { and, asc, desc, eq, gt, isNotNull, like, lte, ne, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { releaseDigestRuns, users } from '../../infrastructure/database/schema';
import { BATCH_SIZES } from '../operations/batchSizes';

const SEND_BATCH_SIZE = 10;

/** Recipients read per keyset page: ten batches, so a page is a bounded read. */
const AUDIENCE_PAGE_SIZE = 100;

/**
 * The Resend ceiling, expressed where it is spent. Every recipient is one request, so a run
 * paces itself (no more than `SENDS_PER_SECOND` leave per second) and stops after
 * `BATCH_SIZES['release-digest']`. The stop is the important half: pacing alone would make one invocation
 * run for hours and hit the Worker wall clock instead of Resend's rate window.
 */
const SENDS_PER_SECOND = 8;

/** Milliseconds one batch of `SEND_BATCH_SIZE` must not finish faster than. */
const MIN_BATCH_INTERVAL_MS = Math.ceil((SEND_BATCH_SIZE / SENDS_PER_SECOND) * 1_000);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface DigestRecipient {
  id: string;
  email: string;
  displayName: string | null;
  username: string | null;
  locale: string | null;
}

/** What one send reports. `suppressed` = recipient opted out; anything else counts as sent. */
export type DigestSendOutcome = 'sent' | 'failed' | 'suppressed';

export interface DigestBroadcastParams {
  db: Db;
  /** The run identity (<= 64 chars): the same key is the same send, so it resumes. */
  runKey: string;
  /** Content ids the run carries, kept on the run row for diagnosis. */
  contentIds: string[];
  /** Mail ONE recipient (consent check + template). A throw counts as failed. */
  sendToRecipient: (recipient: DigestRecipient) => Promise<DigestSendOutcome>;
  /** Called once, only when the audience was fully drained, before the run is closed. */
  onComplete?: () => Promise<void>;
  /** Per-invocation ceiling in recipients (clamped to `BATCH_SIZES['release-digest']`). */
  maxSends?: number;
  /** Ceiling on the run's cumulative sent + failed; reaching it closes the run (see header). */
  totalSendCap?: number;
  /** Called once when `totalSendCap` closed the run before the audience was drained. */
  onCapReached?: () => Promise<void>;
  /** Where a NEW run starts: after this user id, wrapping round to it (see header). */
  startAfterUserId?: string | null;
  /**
   * Called with each batch just BEFORE its sends: a caller resolves per-batch state in one read (the Daily AI Brief
   * reads the whole batch's email consent in a single query instead of one read per recipient).
   */
  prepareBatch?: (batch: DigestRecipient[]) => Promise<void>;
  /**
   * When a NEW run opens, every OTHER run still `running` whose key starts with this prefix is closed as
   * `abandoned`: an earlier day's brief email that never finished must not stay open forever.
   */
  abandonStaleKeyPrefix?: string;
}

export interface DigestBroadcastResult {
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
  /** False -> the audience was not drained; the next invocation resumes here. */
  complete: boolean;
  /** True -> `totalSendCap` closed the run before the audience was drained. */
  capReached?: boolean;
}

export async function runDigestBroadcast(params: DigestBroadcastParams): Promise<DigestBroadcastResult> {
  const { db, runKey, contentIds, sendToRecipient, onComplete, onCapReached, totalSendCap } = params;
  const perRun = Math.min(Math.max(params.maxSends ?? BATCH_SIZES['release-digest'], 0), BATCH_SIZES['release-digest']);
  const startAfter = params.startAfterUserId ?? null;
  const run = await openOrResumeRun(db, runKey, contentIds, startAfter, params.abandonStaleKeyPrefix);

  let sent = run.sent;
  let suppressed = run.suppressed;
  let failed = run.failed;
  let recipients = run.recipients;
  let cursor = run.cursorUserId;
  let sentThisRun = 0;
  let drained = false;
  // With a rotation origin the walk has two legs: after the origin to the end ('tail'), then from the start
  // up to the origin ('head'). The leg is STORED on the run (`wrapped`), not inferred from the cursor: a head leg
  // that stopped exactly at the origin (cursor === startAfter) looks just like a tail leg that has not started.
  // The cursor-below-origin test stays as the fallback for a row written before the column existed.
  let leg: 'tail' | 'head' = startAfter && (run.wrapped || (cursor && cursor < startAfter)) ? 'head' : 'tail';
  const toHead = (): boolean => {
    if (!startAfter || leg === 'head') return false;
    leg = 'head';
    cursor = null;
    return true;
  };
  const capSpent = () => totalSendCap !== undefined && sent + failed >= totalSendCap;
  const allowance = () => Math.min(perRun - sentThisRun, totalSendCap === undefined ? Number.POSITIVE_INFINITY : totalSendCap - (sent + failed));

  while (!drained && allowance() > 0) {
    // Verified accounts only (an unverified address was never proven owned), never a
    // suspended one. Keyset, not OFFSET: an offset re-reads what was already mailed and
    // shifts under a concurrent signup, which for a mail send means a silently skipped
    // recipient, not merely a slow page.
    const page = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        username: users.username,
        locale: users.locale,
      })
      .from(users)
      .where(and(
        isNotNull(users.emailVerifiedAt),
        eq(users.isSuspended, false),
        ...(cursor ? [gt(users.id, cursor)] : []),
        ...(leg === 'head' && startAfter ? [lte(users.id, startAfter)] : []),
      ))
      .orderBy(asc(users.id))
      .limit(AUDIENCE_PAGE_SIZE);

    if (page.length === 0) {
      if (toHead()) continue;
      drained = true;
      break;
    }

    let consumed = 0;
    while (consumed < page.length && allowance() > 0) {
      const batch = page.slice(consumed, consumed + Math.min(SEND_BATCH_SIZE, allowance()));
      const startedAt = Date.now();
      await params.prepareBatch?.(batch);
      const outcomes = await Promise.allSettled(batch.map((recipient) => sendToRecipient(recipient)));
      for (const outcome of outcomes) {
        if (outcome.status === 'rejected') failed += 1;
        else if (outcome.value === 'suppressed') suppressed += 1;
        else sent += 1;
      }
      recipients += batch.length;
      sentThisRun += batch.length;
      consumed += batch.length;
      cursor = batch[batch.length - 1]!.id;
      // Written per BATCH, not per page: the cursor is the only thing standing between an
      // eviction and a duplicate send, so it is never further behind than one batch.
      await saveRunProgress(db, run.id, { cursor, recipients, sent, suppressed, failed, wrapped: leg === 'head' });

      // Hold the Resend rate window.
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_BATCH_INTERVAL_MS && allowance() > 0) {
        await sleep(MIN_BATCH_INTERVAL_MS - elapsed);
      }
    }

    // A page the budget cut short is not the end of the audience.
    if (consumed >= page.length && page.length < AUDIENCE_PAGE_SIZE && !toHead()) drained = true;
  }

  const capReached = !drained && capSpent();
  if (drained) {
    // The send reached the end of the audience: let the caller flag its content "sent", then
    // close the run so a later invocation starts a fresh one.
    if (onComplete) await onComplete();
    await completeRun(db, run.id);
  } else if (capReached) {
    if (onCapReached) await onCapReached();
    await completeRun(db, run.id);
  }

  return { recipients, sent, suppressed, failed, complete: drained, ...(capReached ? { capReached } : {}) };
}

/**
 * The last cursor any EARLIER run under `prefix` reached (excluding `exceptKey`), or null. The Daily AI Brief
 * starts today's rotation after it, so a capped daily send walks the whole audience over successive days.
 */
export async function lastCursorForKeyPrefix(db: Db, prefix: string, exceptKey: string): Promise<string | null> {
  const [row] = await db
    .select({ cursor: releaseDigestRuns.cursorUserId })
    .from(releaseDigestRuns)
    .where(and(like(releaseDigestRuns.noteKey, `${prefix}%`), ne(releaseDigestRuns.noteKey, exceptKey), isNotNull(releaseDigestRuns.cursorUserId)))
    .orderBy(desc(releaseDigestRuns.startedAt))
    .limit(1);
  return row?.cursor ?? null;
}

// -- run progress -----------------------------------------------------------

interface DigestRunState {
  id: string;
  cursorUserId: string | null;
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
  /** The rotating walk has wrapped from the tail to the head of the audience. */
  wrapped: boolean;
}

/**
 * The open run for this key, or a new one (starting at the rotation origin, when given). Never two. A NEW run first
 * abandons every other still-running run under `abandonPrefix` (an earlier day's run that never finished).
 */
async function openOrResumeRun(
  db: Db,
  runKey: string,
  contentIds: string[],
  startAfter: string | null,
  abandonPrefix?: string,
): Promise<DigestRunState> {
  const [existing] = await db
    .select({
      id: releaseDigestRuns.id,
      cursorUserId: releaseDigestRuns.cursorUserId,
      recipients: releaseDigestRuns.recipients,
      sent: releaseDigestRuns.sent,
      suppressed: releaseDigestRuns.suppressed,
      failed: releaseDigestRuns.failed,
      wrapped: releaseDigestRuns.wrapped,
    })
    .from(releaseDigestRuns)
    .where(and(eq(releaseDigestRuns.noteKey, runKey), eq(releaseDigestRuns.status, 'running')))
    .limit(1);
  if (existing) return existing;

  if (abandonPrefix) {
    await db.update(releaseDigestRuns)
      .set({ status: 'abandoned', completedAt: sql`NOW()`, updatedAt: sql`NOW()` })
      .where(and(like(releaseDigestRuns.noteKey, `${abandonPrefix}%`), ne(releaseDigestRuns.noteKey, runKey), eq(releaseDigestRuns.status, 'running')));
  }

  const [created] = await db
    .insert(releaseDigestRuns)
    .values({ noteKey: runKey, noteIds: contentIds, status: 'running', ...(startAfter ? { cursorUserId: startAfter } : {}) })
    .returning({ id: releaseDigestRuns.id });
  return { id: created!.id, cursorUserId: startAfter, recipients: 0, sent: 0, suppressed: 0, failed: 0, wrapped: false };
}

async function saveRunProgress(
  db: Db,
  id: string,
  progress: { cursor: string; recipients: number; sent: number; suppressed: number; failed: number; wrapped: boolean },
): Promise<void> {
  await db.update(releaseDigestRuns)
    .set({
      cursorUserId: progress.cursor,
      wrapped: progress.wrapped,
      recipients: progress.recipients,
      sent: progress.sent,
      suppressed: progress.suppressed,
      failed: progress.failed,
      updatedAt: sql`NOW()`,
    })
    .where(eq(releaseDigestRuns.id, id));
}

async function completeRun(db: Db, id: string): Promise<void> {
  await db.update(releaseDigestRuns)
    .set({ status: 'completed', completedAt: sql`NOW()`, updatedAt: sql`NOW()` })
    .where(eq(releaseDigestRuns.id, id));
}
