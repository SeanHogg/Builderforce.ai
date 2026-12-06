/**
 * Release digest — the marketing email for new features. ONE runner backs three
 * triggers, differing only in WHICH notes it carries:
 *
 *   - the Friday cron (`0 16 * * 5`) and the "send all unsent now" admin button
 *     → every PUBLISHED note not yet emailed (`opts.noteIds` omitted);
 *   - the per-note "Send now" admin action → exactly that note (`opts.noteIds`),
 *     which lets a superadmin push a single announcement off-cycle.
 *
 * Whatever the trigger, one run:
 *
 *   1. Resolve the note set. Empty → a no-op (a quiet week sends no mail); the
 *      weekly set is capped (see `MAX_NOTES_PER_DIGEST`) so a bulk publish is
 *      announced over several digests rather than in one unreadable email.
 *   2. Mail each verified, non-suspended account through `sendLifecycleEmail`
 *      (product_updates category) — consent is checked per recipient and every
 *      mail carries a working unsubscribe link; opted-out users are counted as
 *      suppressed, never mailed.
 *   3. Stamp the notes emailed AFTER the delivery pass, so a run that dies
 *      mid-way re-sends (at-least-once) instead of losing notes — AND so a note
 *      sent here is excluded from the next weekly digest (the "sent" flag is
 *      `release_notes.emailed_at`, which the weekly query filters on).
 *
 * Steps 2-3's audience walk (keyset paging, batches, pacing, the per-run cap and resume
 * through `release_digest_runs`) is the shared `runDigestBroadcast` primitive, which the
 * Daily AI Brief also runs on. This module owns only what is specific to release notes:
 * which notes, the run key, and the template.
 */

import { resolveAppBaseUrl, type Env } from '../../env';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { sendReleaseDigestEmail, type ReleaseDigestItem } from '../../infrastructure/email/EmailService';
import { sendLifecycleEmail } from './sendEmail';
import { runDigestBroadcast } from './digestBroadcast';
import {
  listUnsentPublishedReleaseNotes,
  listPublishedReleaseNotesByIds,
  markReleaseNotesEmailed,
} from '../product/releaseNotes';

/**
 * The identity of a run: its note ids, ordered. Two invocations carrying the
 * same notes are the same send, which is what `uq_release_digest_run_open`
 * enforces and what makes resuming, rather than duplicating, the default.
 */
function digestNoteKey(noteIds: string[]): string {
  return [...noteIds].sort().join(',').slice(0, 64);
}

/**
 * Upper bound on the notes ONE weekly digest carries. The email inlines every
 * note's full body, so a batch published in bulk — migration 0474 published 23
 * at once — would go out as a single unreadable mail, heavy enough to hurt
 * deliverability on the one message the product uses to announce itself.
 *
 * The overflow is NOT dropped: only the notes this run mailed are stamped
 * `emailed_at`, so the remainder are simply the front of the next digest. The
 * unsent query is oldest-published first, so a backlog is announced in the order
 * it shipped rather than newest-first with the tail arriving weeks later.
 *
 * The per-note admin trigger (`opts.noteIds`) is deliberately NOT capped: naming
 * ids is an explicit instruction, not a backlog being drained.
 */
const MAX_NOTES_PER_DIGEST = 8;

export interface ReleaseDigestRunResult {
  /** Release notes included in this digest (0 → nothing was sent). */
  notes: number;
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
  /** False -> the audience was not drained; the next invocation resumes here. */
  complete: boolean;
}

export interface ReleaseDigestOptions {
  /** Restrict the send to these published notes (manual per-note trigger). Omit
   *  for the full "every unsent published note" digest (cron + send-all). */
  noteIds?: string[];
  /** Per-invocation recipient ceiling (the operation's `batchSize`); default `BATCH_SIZES['release-digest']`. */
  maxSends?: number;
}

export async function runReleaseDigest(
  env: Env,
  dbOverride?: Db,
  opts: ReleaseDigestOptions = {},
): Promise<ReleaseDigestRunResult> {
  const db = dbOverride ?? buildDatabase(env);

  const notes = opts.noteIds
    ? await listPublishedReleaseNotesByIds(db, opts.noteIds)
    : (await listUnsentPublishedReleaseNotes(db)).slice(0, MAX_NOTES_PER_DIGEST);
  if (notes.length === 0) {
    return { notes: 0, recipients: 0, sent: 0, suppressed: 0, failed: 0, complete: true };
  }

  const items: ReleaseDigestItem[] = notes.map((n) => ({
    version: n.version,
    title: n.title,
    body: n.body,
    category: n.category,
  }));

  const appBaseUrl = resolveAppBaseUrl(env);
  const noteIds = notes.map((n) => n.id);

  const totals = await runDigestBroadcast({
    db,
    runKey: digestNoteKey(noteIds),
    contentIds: noteIds,
    maxSends: opts.maxSends,
    sendToRecipient: (recipient) =>
      sendLifecycleEmail(
        env,
        db,
        recipient.email,
        'product_updates',
        (ctx) => sendReleaseDigestEmail(
          env,
          recipient.email,
          recipient.displayName ?? recipient.username,
          items,
          appBaseUrl,
          ctx.unsubscribeUrl,
          ctx.locale,
        ),
        { storedLocale: recipient.locale },
      ),
    // The digest reached the end of the audience: flag the notes "sent" so next week's run
    // only carries what ships between now and then.
    onComplete: () => markReleaseNotesEmailed(env, db, noteIds),
  });

  const result = { notes: notes.length, ...totals };
  console.log(`[release-digest] notes=${result.notes} recipients=${result.recipients} sent=${result.sent} suppressed=${result.suppressed} failed=${result.failed} complete=${result.complete}`);
  return result;
}
