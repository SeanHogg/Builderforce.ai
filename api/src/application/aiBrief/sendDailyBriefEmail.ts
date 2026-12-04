/**
 * The Daily AI Brief email broadcast (sweep `ai-brief-email`, `after: 'ai-brief'`).
 *
 * It mails the LATEST published issue through the shared `runDigestBroadcast` (keyset audience paging,
 * batches, pacing, the per-run cap, resume via `release_digest_runs` under the run key `ai-brief:<date>`),
 * the same primitive the release digest runs on. The category is `digests`: the
 * `email_preferences.digests` column is the Daily AI Brief opt-out, and a missing preferences row means the
 * user is opted in. `sendLifecycleEmail` checks that consent per recipient (an opted-out user is counted
 * `suppressed`, never mailed) and hands the template the unsubscribe URL it must render.
 *
 * `ai_brief_issues.emailed_at` is stamped by `onComplete`, i.e. ONLY after the whole audience was reached;
 * a run that stopped on its send ceiling resumes at its cursor on the next invocation.
 *
 * An issue older than `MAX_EMAIL_AGE_DAYS` is never mailed: a brief is news, and "no issue today" must not
 * make yesterday's (or last week's) arrive as if it were fresh.
 */
import { BRIEF_EMAIL_CATEGORY } from '@builderforce/ai-brief-contract';
import { resolveAppBaseUrl, type Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { AiBriefDbRepository } from '../../infrastructure/aiBrief/aiBriefRepository';
import { sendDailyBriefEmail, type DailyBriefEmailIssue } from '../../infrastructure/email/dailyBriefEmail';
import { runDigestBroadcast } from '../email/digestBroadcast';
import { sendLifecycleEmail } from '../email/sendEmail';
import type { AiBriefRepository, IssueRecord } from './briefPorts';

/** Newest issue date that is still worth mailing, in days before today (UTC). */
export const MAX_EMAIL_AGE_DAYS = 2;

export type BriefEmailStatus = 'no-issue' | 'already-emailed' | 'sent';

export interface BriefEmailResult {
  status: BriefEmailStatus;
  /** The issue date mailed (or found already mailed); null when there was no issue to mail. */
  date: string | null;
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
  /** False -> the audience was not drained; the next invocation resumes here. */
  complete: boolean;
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
  opts: { repo?: AiBriefRepository; now?: Date } = {},
): Promise<BriefEmailResult> {
  const repo = opts.repo ?? new AiBriefDbRepository(db);
  const now = opts.now ?? new Date();

  const issue = await repo.latestPublishedIssue();
  if (!issue) return NONE;
  const oldest = new Date(now.getTime() - MAX_EMAIL_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);
  if (issue.date < oldest) return NONE;
  if (issue.emailedAt) return { ...NONE, status: 'already-emailed', date: issue.date };

  const emailIssue = toEmailIssue(issue);
  const appBaseUrl = resolveAppBaseUrl(env);

  const totals = await runDigestBroadcast({
    db,
    runKey: `ai-brief:${issue.date}`,
    contentIds: [issue.id],
    sendToRecipient: (recipient) =>
      sendLifecycleEmail(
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
        { storedLocale: recipient.locale, deliveryType: 'lifecycle:daily-ai-brief' },
      ),
    onComplete: () => repo.markIssueEmailed(issue.id, now),
  });

  return { status: 'sent', date: issue.date, ...totals };
}

/** The sweep summary line. */
export function describeBriefEmail(result: BriefEmailResult): string {
  if (result.status === 'no-issue') return 'no issue to email';
  if (result.status === 'already-emailed') return `issue ${result.date} already emailed`;
  return `issue ${result.date}: recipients ${result.recipients}, sent ${result.sent}, suppressed ${result.suppressed}, failed ${result.failed}, complete ${result.complete}`;
}
