/**
 * The Daily AI Brief email stage: ONE bounded batch per call (the stage machine's last stage).
 *
 * It mails TODAY's published issue through the shared `runDigestBroadcast` (keyset audience paging,
 * batches, pacing, resume via `release_digest_runs` under the run key `ai-brief:<date>`),
 * the same primitive the release digest runs on, inside the free tier: at most
 * `BRIEF_EMAIL_SENDS_PER_BATCH` (8) sends per call and `AI_BRIEF_EMAIL_DAILY_CAP` per day. The audience rotates:
 * a new day starts after the last user the previous day's run reached, so a cap smaller than the audience
 * still reaches everyone over successive days. The category is `digests`: the
 * `email_preferences.digests` column is the Daily AI Brief opt-out, and a missing preferences row means the
 * user is opted in. The batch's consent is read in ONE `inArray` query (`getEmailPreferencesBatch`) and handed to
 * `sendLifecycleEmail`, which applies it (an opted-out user is counted `suppressed`, never mailed) without a
 * per-recipient read and hands the template the unsubscribe URL it must render. A new day's run closes any earlier
 * `ai-brief:*` run that is still open (`abandoned`).
 *
 * `ai_brief_issues.emailed_at` is stamped when the audience is exhausted OR the daily cap is reached (the
 * result says which); a run that stopped on its per-call ceiling resumes at its cursor on the next call.
 *
 * Only today's issue is mailed: a brief is news, and "no issue today" must not make yesterday's (or last
 * week's) arrive as if it were fresh. Recipients the cap did not reach are not owed that issue.
 */
import { BRIEF_EMAIL_CATEGORY } from '@builderforce/ai-brief-contract';
import { resolveAppBaseUrl, type Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { sendDailyBriefEmail, type DailyBriefEmailIssue } from '../../infrastructure/email/dailyBriefEmail';
import { lastCursorForKeyPrefix, runDigestBroadcast } from '../email/digestBroadcast';
import { getEmailPreferencesBatch, normalizeEmailKey, type EmailPreferenceState } from '../email/emailPreferences';
import { sendLifecycleEmail } from '../email/sendEmail';
import type { AiBriefRepository, IssueRecord } from './briefPorts';
import { BRIEF_EMAIL_SENDS_PER_BATCH } from './briefStageCosts';

/**
 * Sends per invocation (re-exported from `briefStageCosts.ts`, where the subrequest table needs it): each is one
 * Resend request, and the batch's consent is ONE query, so a stage stays inside the Free 50-subrequest budget.
 */
export { BRIEF_EMAIL_SENDS_PER_BATCH };
/** Daily sends when `AI_BRIEF_EMAIL_DAILY_CAP` is unset: headroom under Resend Free's 100/day for transactional mail. */
export const BRIEF_EMAIL_DEFAULT_DAILY_CAP = 90;

/**
 * The daily send ceiling from `AI_BRIEF_EMAIL_DAILY_CAP`; a missing, blank, non-numeric or negative value is the
 * default (a blank var is `Number('') === 0`, which would silently mean "send nothing").
 */
export function briefEmailDailyCap(env: Pick<Env, 'AI_BRIEF_EMAIL_DAILY_CAP'>): number {
  const text = env.AI_BRIEF_EMAIL_DAILY_CAP?.trim();
  if (!text) return BRIEF_EMAIL_DEFAULT_DAILY_CAP;
  const raw = Number(text);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : BRIEF_EMAIL_DEFAULT_DAILY_CAP;
}

export type BriefEmailStatus = 'no-issue' | 'already-emailed' | 'sent';

export interface BriefEmailResult {
  status: BriefEmailStatus;
  /** The issue date mailed (or found already mailed); null when there was no issue to mail. */
  date: string | null;
  /** CUMULATIVE for the day's run (a resumed run carries its earlier batches). */
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
  /** Sends THIS call attempted (what its subrequest cost is made of); `recipients` is the day's running total. */
  attempted?: number;
  /** False -> the audience was not drained; the next invocation resumes here. */
  complete: boolean;
  /** True -> the daily cap closed the run before the audience was drained. */
  capReached?: boolean;
}

const NONE: BriefEmailResult = { status: 'no-issue', date: null, recipients: 0, sent: 0, suppressed: 0, failed: 0, complete: true };

/** The email's view of an issue: the title, link and one-line summary of each item, and the recommendations. */
export function toEmailIssue(issue: IssueRecord): DailyBriefEmailIssue {
  return {
    date: issue.date,
    headline: issue.headline,
    summary: issue.summary,
    items: issue.items.map((item) => ({
      title: item.title,
      url: item.url,
      category: item.category,
      evidence: item.evidence,
      summary: item.summary,
    })),
    recommendations: issue.recommendations.map((rec) => ({ title: rec.title, rationale: rec.rationale })),
  };
}

export async function broadcastDailyBrief(
  env: Env,
  db: Db,
  opts: { repo: AiBriefRepository; now?: Date },
): Promise<BriefEmailResult> {
  const repo = opts.repo;
  const now = opts.now ?? new Date();

  const issue = await repo.publishedIssueByDate(now.toISOString().slice(0, 10));
  if (!issue) return NONE;
  if (issue.emailedAt) return { ...NONE, status: 'already-emailed', date: issue.date };

  const emailIssue = toEmailIssue(issue);
  const appBaseUrl = resolveAppBaseUrl(env);
  const runKey = `ai-brief:${issue.date}`;
  const stamp = () => repo.markIssueEmailed(issue.id, now);

  // The batch's consent, read in ONE query before its sends (`prepareBatch`): an opted-out user is filtered out by
  // `sendLifecycleEmail` (counted `suppressed`, never mailed) and no recipient costs a preference read of its own.
  const consent = new Map<string, EmailPreferenceState>();
  // `totals.recipients` is the run's cumulative count; what THIS call spent is the sends it started.
  let attempted = 0;

  const totals = await runDigestBroadcast({
    db,
    runKey,
    maxSends: BRIEF_EMAIL_SENDS_PER_BATCH,
    totalSendCap: briefEmailDailyCap(env),
    startAfterUserId: await lastCursorForKeyPrefix(db, 'ai-brief:', runKey),
    abandonStaleKeyPrefix: 'ai-brief:',
    contentIds: [issue.id],
    prepareBatch: async (batch) => {
      for (const [email, state] of await getEmailPreferencesBatch(db, batch.map((recipient) => recipient.email))) {
        consent.set(email, state);
      }
    },
    sendToRecipient: (recipient) => {
      attempted += 1;
      return sendLifecycleEmail(
        env,
        db,
        recipient.email,
        BRIEF_EMAIL_CATEGORY,
        (ctx) => sendDailyBriefEmail(
          env,
          recipient.email,
          recipient.displayName ?? recipient.username,
          emailIssue,
          appBaseUrl,
          ctx.unsubscribeUrl,
          ctx.locale,
        ),
        {
          storedLocale: recipient.locale,
          deliveryType: 'lifecycle:daily-ai-brief',
          preferences: consent.get(normalizeEmailKey(recipient.email)),
        },
      );
    },
    onComplete: stamp,
    onCapReached: stamp,
  });

  return { status: 'sent', date: issue.date, ...totals, attempted };
}

/** The sweep summary line. */
export function describeBriefEmail(result: BriefEmailResult): string {
  if (result.status === 'no-issue') return 'no issue to email';
  if (result.status === 'already-emailed') return `issue ${result.date} already emailed`;
  return `issue ${result.date}: recipients ${result.recipients}, sent ${result.sent}, suppressed ${result.suppressed}, failed ${result.failed}, complete ${result.complete}${result.capReached ? ' (daily cap reached)' : ''}`;
}
