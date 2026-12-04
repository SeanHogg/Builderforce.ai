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
 *   - a run stops at `MAX_SENDS_PER_RUN` and stays `running`, so a large audience is drained
 *     across invocations instead of blowing the Resend rate window or the Worker CPU budget.
 *
 * Only a run that reaches the END of the audience calls `onComplete` (stamping `emailed_at`
 * for notes / issues) and closes its row. A partial run leaves the content unsent, which is
 * what keeps "resume" and "at-least-once" from contradicting each other.
 *
 * Per-recipient consent is NOT decided here: the caller's `sendToRecipient` goes through
 * `sendLifecycleEmail`, which reads the cached `email_preferences` record.
 */

import { and, asc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { releaseDigestRuns, users } from '../../infrastructure/database/schema';

const SEND_BATCH_SIZE = 10;

/** Recipients read per keyset page: ten batches, so a page is a bounded read. */
const AUDIENCE_PAGE_SIZE = 100;

/**
 * The Resend ceiling, expressed where it is spent. Every recipient is one request, so a run
 * paces itself (no more than `SENDS_PER_SECOND` leave per second) and stops after
 * `MAX_SENDS_PER_RUN`. The stop is the important half: pacing alone would make one invocation
 * run for hours and hit the Worker wall clock instead of Resend's rate window.
 */
const SENDS_PER_SECOND = 8;
const MAX_SENDS_PER_RUN = 2_000;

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
}

export interface DigestBroadcastResult {
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
  /** False -> the audience was not drained; the next invocation resumes here. */
  complete: boolean;
}

export async function runDigestBroadcast(params: DigestBroadcastParams): Promise<DigestBroadcastResult> {
  const { db, runKey, contentIds, sendToRecipient, onComplete } = params;
  const run = await openOrResumeRun(db, runKey, contentIds);

  let sent = run.sent;
  let suppressed = run.suppressed;
  let failed = run.failed;
  let recipients = run.recipients;
  let cursor = run.cursorUserId;
  let sentThisRun = 0;
  let drained = false;

  while (!drained && sentThisRun < MAX_SENDS_PER_RUN) {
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
      ))
      .orderBy(asc(users.id))
      .limit(AUDIENCE_PAGE_SIZE);

    if (page.length === 0) { drained = true; break; }

    for (let i = 0; i < page.length && sentThisRun < MAX_SENDS_PER_RUN; i += SEND_BATCH_SIZE) {
      const batch = page.slice(i, i + SEND_BATCH_SIZE);
      const startedAt = Date.now();
      const outcomes = await Promise.allSettled(batch.map((recipient) => sendToRecipient(recipient)));
      for (const outcome of outcomes) {
        if (outcome.status === 'rejected') failed += 1;
        else if (outcome.value === 'suppressed') suppressed += 1;
        else sent += 1;
      }
      recipients += batch.length;
      sentThisRun += batch.length;
      cursor = batch[batch.length - 1]!.id;
      // Written per BATCH, not per page: the cursor is the only thing standing between an
      // eviction and a duplicate send, so it is never further behind than one batch.
      await saveRunProgress(db, run.id, { cursor, recipients, sent, suppressed, failed });

      // Hold the Resend rate window.
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_BATCH_INTERVAL_MS && sentThisRun < MAX_SENDS_PER_RUN) {
        await sleep(MIN_BATCH_INTERVAL_MS - elapsed);
      }
    }

    if (page.length < AUDIENCE_PAGE_SIZE) drained = true;
  }

  if (drained) {
    // The send reached the end of the audience: let the caller flag its content "sent", then
    // close the run so a later invocation starts a fresh one.
    if (onComplete) await onComplete();
    await completeRun(db, run.id);
  }

  return { recipients, sent, suppressed, failed, complete: drained };
}

// -- run progress -----------------------------------------------------------

interface DigestRunState {
  id: string;
  cursorUserId: string | null;
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
}

/** The open run for this key, or a new one. Never two. */
async function openOrResumeRun(db: Db, runKey: string, contentIds: string[]): Promise<DigestRunState> {
  const [existing] = await db
    .select({
      id: releaseDigestRuns.id,
      cursorUserId: releaseDigestRuns.cursorUserId,
      recipients: releaseDigestRuns.recipients,
      sent: releaseDigestRuns.sent,
      suppressed: releaseDigestRuns.suppressed,
      failed: releaseDigestRuns.failed,
    })
    .from(releaseDigestRuns)
    .where(and(eq(releaseDigestRuns.noteKey, runKey), eq(releaseDigestRuns.status, 'running')))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(releaseDigestRuns)
    .values({ noteKey: runKey, noteIds: contentIds, status: 'running' })
    .returning({ id: releaseDigestRuns.id });
  return { id: created!.id, cursorUserId: null, recipients: 0, sent: 0, suppressed: 0, failed: 0 };
}

async function saveRunProgress(
  db: Db,
  id: string,
  progress: { cursor: string; recipients: number; sent: number; suppressed: number; failed: number },
): Promise<void> {
  await db.update(releaseDigestRuns)
    .set({
      cursorUserId: progress.cursor,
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
