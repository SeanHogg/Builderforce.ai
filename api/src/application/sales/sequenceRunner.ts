/**
 * The cadence runner — the thing that makes a `sequence` object actually send.
 *
 * ── WHY THIS IS A SWEEP AND NOT A SCHEDULER ─────────────────────────────────────
 * A cadence is "day 0 email, day 2 social, day 4 call, day 7 breakup". The tempting
 * implementation is a timer per enrolled person. This platform already refused that shape
 * twice — `question_sets.remind_after_days` (0479) and `signature_requests` both store the
 * INTENT and let one sweep ask "who is due", for the reason 0479's own comment gives: a
 * per-person timer is state that has to survive a redeploy, and a sweep is a predicate
 * over rows that already exist.
 *
 * So the cadence lives entirely on the canvas object (steps + enrolments), and this reads
 * it. `sequenceDueSteps` in the shared contract is the whole rule — the same function the
 * card's progress bar reads, so what the seller SEES about to happen is what happens.
 *
 * ── WHY THE CURSOR IS `stepsSent` AND NOT A PER-STEP LOG ────────────────────────
 * An enrolment carries a count, not a list of sends. The count is enough to answer both
 * questions the runner asks (what is next; are they finished) and it is the only shape
 * that cannot get into a state where a person is simultaneously "sent step 3" and "not
 * sent step 2". A send LOG is not lost — every send writes an `activity_log` row, which is
 * the audit store and the right place for "what actually went out".
 *
 * ── WHY A FAILED SEND DOES NOT ADVANCE THE CURSOR ───────────────────────────────
 * `retryable` decides. A transient provider error leaves `stepsSent` alone so the next
 * tick tries again; a permanent one (a revoked mailbox, a bad address) STOPS that person
 * rather than retrying forever against a wall. That is the same contract the campaign
 * engine already documents for `sendFromMailbox`, applied here rather than re-invented.
 *
 * ── WHY A DO-NOT-CONTACT RECIPIENT STOPS, AND IS NOT RETRIED ────────────────────
 * A sequence send does not go through campaign materialisation, so it does not inherit
 * the campaign path's suppression. The runner therefore asks `suppressedEmails` itself —
 * ONCE per cadence for every due step whose contact is an address or an E.164 number, on
 * EVERY channel (a call, text or task step reaches the same person and must stop for them
 * too, with no follow-up card created) — and a hit is a terminal stop: no send, no card,
 * no retry. The enrolment gets `stoppedAtISO` exactly like any other permanent failure.
 * Retrying would only re-ask a question whose answer a person already gave.
 *
 * The contact is compared, and mailed, as its PARSED address (`bareAddress`), so
 * `Jane <a@x.com>` matches the list and is sent to as `a@x.com`.
 *
 * The `sequence.send_failed` row for a stop does NOT carry the address: a person on the
 * list may be there because they asked to be erased, and the activity log is not a store
 * the erasure reaches. It names the sequence instead, which is enough to find the enrolment.
 */

import { asJsonRecord } from '../../domain/shared/json';
import { eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import {
  readSequenceEnrolments, readSequenceSteps, sequenceDueSteps, sequenceNextDueAt,
  type SequenceDueStep,
} from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import {
  creationSessionObjects, creationSessions, mailboxConnections,
} from '../../infrastructure/database/schema';
import { suppressedEmails, suppressionKey } from '../marketing/suppression';
import { boardRevisionBump, boardWrittenDirectly, type WrittenBoard } from '../creation/boardWrittenDirectly';
import { recordActivity, SYSTEM_ACTOR } from '../activity/activityLog';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { BATCH_SIZES } from '../operations/batchSizes';
import { dispatchSequenceStep } from './sequenceDispatch';

const SOURCE = 'application/sales/sequenceRunner.ts';

/** `next_due_at` for a cadence nobody will ever be due on (not running, everyone done). A
 *  real timestamp rather than NULL, because NULL means "unknown, evaluate me". An edit that
 *  restarts it clears the stamp through the 1234 trigger. */
const NEVER_DUE = new Date('9999-12-31T00:00:00.000Z');

/** The stamp to store after a cadence's content is `content`. */
function nextDueStamp(content: Record<string, unknown>): Date {
  return sequenceNextDueAt({ state: content.sequenceState, steps: content.steps, enrolments: content.enrolments }) ?? NEVER_DUE;
}
/** And how many people inside one cadence. A 2,000-person cadence sends in batches over
 *  successive ticks rather than trying to send 2,000 emails in one invocation — which is
 *  also the only behaviour a provider's rate limit will tolerate. */
const MAX_SENDS_PER_SEQUENCE = 25;

export interface SequenceSweepResult {
  sequences: number;
  sent: number;
  stopped: number;
  failed: number;
}

/** One connected mailbox per tenant, for every tenant in `tenantIds`, in ONE statement (none when empty). */
export async function mailboxIdsByTenant(db: Db, tenantIds: readonly number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const distinct = [...new Set(tenantIds)];
  if (distinct.length === 0) return out;
  const found = await db.select({ tenantId: mailboxConnections.tenantId, id: mailboxConnections.id })
    .from(mailboxConnections)
    .where(acrossTenants(mailboxConnections, 'scheduled_sweep', inArray(mailboxConnections.tenantId, distinct)));
  for (const mailbox of found) if (!out.has(mailbox.tenantId)) out.set(mailbox.tenantId, mailbox.id);
  return out;
}

/**
 * Drive every running cadence one tick.
 *
 * One indexed read (`idx_creation_objects_sequence_due`, migration 1234) of only the
 * cadences with a step due now or never evaluated since their last edit — so an idle tick
 * is one statement that returns nothing, instead of 40 JSON blobs evaluated in JS.
 */
export async function runSequenceSweep(
  env: Env,
  now = new Date(),
  db: Db = buildDatabase(env),
  // How many cadences one tick drives (`BATCH_SIZES['sequence-cadence']`): a bound, not a guess — a
  // cadence step is a day apart, so nothing is starved by a cap that keeps a tick inside a Worker's budget.
  // Only DUE (or never-evaluated) cadences count toward it — see `next_due_at` (1234).
  opts: { batchSize?: number } = {},
): Promise<SequenceSweepResult> {
  /** The boards this tick wrote, each once however many cadences and cards it holds. */
  const written = new Map<string, WrittenBoard>();
  try {
    return await driveDueCadences(env, now, db, opts.batchSize ?? BATCH_SIZES['sequence-cadence'], written);
  } finally {
    // Also when a later cadence failed: what the earlier ones wrote is committed.
    for (const board of written.values()) await boardWrittenDirectly(db, env, board);
  }
}

async function driveDueCadences(
  env: Env,
  now: Date,
  db: Db,
  batchSize: number,
  written: Map<string, WrittenBoard>,
): Promise<SequenceSweepResult> {
  const rows = await db.select({
    id: creationSessionObjects.id,
    content: creationSessionObjects.content,
    geometry: creationSessionObjects.canvasData,
    sessionId: creationSessionObjects.sessionId,
    tenantId: creationSessions.tenantId,
    sessionTitle: creationSessions.title,
  }).from(creationSessionObjects)
    .innerJoin(creationSessions, eq(creationSessions.id, creationSessionObjects.sessionId))
    // The platform acting on its own schedule over every tenant's cadences — which is
    // what a sweep IS. It still names what it acts ON: RUNNING cadences on ACTIVE boards,
    // never "every canvas object".
    .where(acrossTenants(
      creationSessions,
      'scheduled_sweep',
      eq(creationSessionObjects.kind, 'sequence'),
      eq(creationSessions.status, 'active'),
      or(isNull(creationSessionObjects.nextDueAt), lte(creationSessionObjects.nextDueAt, now)),
    ))
    // Unknown (just edited) first, then the longest-overdue.
    .orderBy(sql`${creationSessionObjects.nextDueAt} asc nulls first`)
    .limit(batchSize);

  const result: SequenceSweepResult = { sequences: 0, sent: 0, stopped: 0, failed: 0 };
  /** Cadences evaluated with nothing to send: only their due stamp is written. */
  const stamps: Array<{ id: string; at: Date }> = [];

  // What is due per cadence is a pure read of its own JSON, so it is settled for the whole tick up
  // front: that is what lets the mailbox lookup below be ONE statement for every due tenant.
  const dueByRow = new Map<string, SequenceDueStep[]>();
  for (const row of rows) {
    const content = asJsonRecord(row.content);
    dueByRow.set(row.id, sequenceDueSteps(
      { state: content.sequenceState, steps: content.steps, enrolments: content.enrolments },
      now,
    ).slice(0, MAX_SENDS_PER_SEQUENCE));
  }
  const mailboxByTenant = await mailboxIdsByTenant(
    db,
    rows.filter((row) => (dueByRow.get(row.id)?.length ?? 0) > 0).map((row) => row.tenantId),
  );

  for (const row of rows) {
    const content = asJsonRecord(row.content);
    const due: SequenceDueStep[] = dueByRow.get(row.id) ?? [];
    if (due.length === 0) {
      stamps.push({ id: row.id, at: nextDueStamp(content) });
      continue;
    }

    result.sequences += 1;

    // Resolved once per TENANT for the whole tick (`mailboxIdsByTenant`), not once per cadence or
    // per person: forty cadences of one tenant would otherwise be forty identical connection
    // lookups, which is the N+1 the performance rule names by name.
    const socialConnectionIds = Array.isArray(content.socialConnectionIds)
      ? content.socialConnectionIds.map((value) => String(value)).slice(0, 8)
      : [];

    // Where a manual step's card lands: below the cadence, in a column. Read off the
    // cadence's own geometry so the cards it spawns appear beside it rather than at the
    // origin of a board the seller may have panned away from.
    const geometry = asJsonRecord(row.geometry);
    const baseX = Number(geometry.x ?? 0);
    const baseY = Number(geometry.y ?? 0) + Number(geometry.h ?? 220) + 40;

    // One statement for every due contact this tick, whatever the step's channel (see the
    // header). If the check itself fails nothing is sent: fail closed, and the cadence stays
    // due so the next tick asks again.
    let suppressed: ReadonlySet<string> = new Set();
    const contacts = due.map((item) => item.enrolment.contactRef).filter((ref) => suppressionKey(ref) !== null);
    if (contacts.length > 0) {
      try {
        suppressed = await suppressedEmails(db, row.tenantId, contacts);
      } catch (error) {
        reportCaughtError(error, { source: SOURCE, operation: 'runSequenceSweep:suppression', context: { sequenceId: row.id } });
        continue;
      }
    }

    const context = {
      tenantId: row.tenantId,
      sessionId: row.sessionId,
      sequenceTitle: String(content.title ?? row.sessionTitle ?? 'Sequence'),
      mailboxId: mailboxByTenant.get(row.tenantId) ?? null,
      socialConnectionIds,
      taskX: baseX,
      taskY: baseY,
      suppressed,
    };
    let spawned = 0;

    // The enrolment list is rewritten as a whole, so the cursor moves for exactly the
    // people who were actually sent to. Matched by `contactRef`, which is the identity a
    // cadence has — an index would be wrong the moment somebody is removed mid-tick.
    const enrolments = readSequenceEnrolments(content.enrolments);
    const byRef = new Map(enrolments.map((row_) => [row_.contactRef, { ...row_ }]));
    const nowISO = now.toISOString();

    for (const item of due) {
      const target = byRef.get(item.enrolment.contactRef);
      if (!target) continue;
      const outcome = await dispatchSequenceStep(
        db, env,
        { ...context, taskY: context.taskY + spawned * 200 },
        item.step, item.enrolment,
      );
      // A step that is only tried again adds no card and moves nobody.
      if (outcome.ok || !outcome.retryable) written.set(row.sessionId, { tenantId: row.tenantId, sessionId: row.sessionId });
      if (outcome.ok && item.step.channel !== 'email' && item.step.channel !== 'social') spawned += 1;

      if (outcome.ok) {
        target.stepsSent = item.stepIndex + 1;
        target.lastSentAtISO = nowISO;
        result.sent += 1;
      } else if (outcome.retryable) {
        // Cursor untouched: the next tick tries this same step again.
        result.failed += 1;
      } else {
        target.stoppedAtISO = nowISO;
        result.stopped += 1;
      }

      await recordActivity(env, db, {
        tenantId: row.tenantId,
        actor: SYSTEM_ACTOR,
        verb: outcome.ok ? 'sequence.sent' : 'sequence.send_failed',
        targetType: 'canvas_object',
        targetId: row.id,
        targetLabel: context.sequenceTitle,
        // A stop for a do-not-contact person names the sequence, never the address.
        summary: outcome.suppressed
          ? `${item.step.channel} step ${item.stepIndex + 1} → not sent, sequence ${row.id}: ${outcome.detail}`
          : `${item.step.channel} step ${item.stepIndex + 1} → ${item.enrolment.contactRef}${outcome.ok ? '' : `: ${outcome.detail}`}`,
        metadata: { channel: item.step.channel, stepIndex: item.stepIndex, retryable: outcome.retryable, sequenceId: row.id },
      });
    }

    const nextEnrolments = enrolments.map((row_) => byRef.get(row_.contactRef) ?? row_);
    const steps = readSequenceSteps(content.steps);
    // A cadence whose every enrolment is finished, replied or stopped is COMPLETED —
    // stated on the object rather than inferred by each reader, so a seller's board shows a
    // cadence that has run its course instead of one that looks perpetually live.
    const allDone = nextEnrolments.length > 0 && nextEnrolments.every((row_) =>
      row_.repliedAtISO || row_.stoppedAtISO || (steps.length > 0 && row_.stepsSent >= steps.length));

    const nextContent = {
      ...content,
      enrolments: nextEnrolments,
      lastRunAt: nowISO,
      ...(allDone ? { sequenceState: 'completed', status: 'Completed' } : {}),
    };
    await db.update(creationSessionObjects)
      // Content and its due stamp together, so the 1234 trigger keeps the stamp. A step
      // left unsent (retryable failure, per-tick send cap) keeps it due — retried next tick.
      // The runner wrote this step's outcome: not attributed to whoever last edited the card.
      .set({ content: nextContent, nextDueAt: nextDueStamp(nextContent), updatedAt: now, updatedBy: null })
      .where(eq(creationSessionObjects.id, row.id));
    await boardRevisionBump(db, { tenantId: row.tenantId, sessionId: row.sessionId }, now);
  }

  // Every nothing-due cadence's stamp in ONE round trip. Content is untouched, so the
  // trigger keeps these, and `updated_at` is left alone — this is bookkeeping, not an edit.
  const [first, ...rest] = stamps.map((s) => db.update(creationSessionObjects)
    .set({ nextDueAt: s.at })
    .where(eq(creationSessionObjects.id, s.id)));
  if (first) await db.batch([first, ...rest]);

  return result;
}
