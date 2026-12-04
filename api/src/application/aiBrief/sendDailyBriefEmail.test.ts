import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The brief broadcast over the REAL `sendLifecycleEmail` (so the `digests` consent gate is exercised) with
 * the audience loop, the preference read and the template stubbed. `digestBroadcast` and `releaseDigest`
 * have their own tests; here: which issue, which category, and when `emailed_at` is stamped.
 */
const broadcast = vi.hoisted(() => ({ runDigestBroadcast: vi.fn() }));
vi.mock('../email/digestBroadcast', () => broadcast);

const prefs = vi.hoisted(() => ({ canSendLifecycleEmail: vi.fn() }));
vi.mock('../email/emailPreferences', async (orig) => ({
  ...(await orig<typeof import('../email/emailPreferences')>()),
  canSendLifecycleEmail: prefs.canSendLifecycleEmail,
}));
vi.mock('../email/emailLocaleResolver', () => ({ resolveEmailLocale: vi.fn(async () => 'en') }));

const mail = vi.hoisted(() => ({ sendDailyBriefEmail: vi.fn(async (..._args: unknown[]) => {}) }));
vi.mock('../../infrastructure/email/dailyBriefEmail', () => mail);

import type { IssueRecord } from './briefPorts';
import { FakeBriefRepo, storedItem } from './briefRepoFake.testUtil';
import { MAX_EMAIL_AGE_DAYS, broadcastDailyBrief, describeBriefEmail, toEmailIssue } from './sendDailyBriefEmail';

const env = { JWT_SECRET: 'secret', APP_URL: 'https://app.test' } as never;
const db = {} as never;
const NOW = new Date('2026-12-04T10:00:00Z');

const audience = [
  { id: 'u1', email: 'in@example.test', displayName: 'In', username: 'in', locale: 'en' },
  { id: 'u2', email: 'out@example.test', displayName: null, username: 'out', locale: 'fr' },
];

let repo: FakeBriefRepo;

async function publish(date: string) {
  repo.items.push(storedItem(1));
  await repo.publishIssue(
    {
      date, headline: 'Headline', summary: 'Sum',
      items: [{ itemId: 'item-0001', rank: 1 }],
      recommendations: [{ rank: 1, title: 'T', rationale: 'R', itemIds: ['item-0001'] }],
    },
    new Date(`${date}T09:00:00Z`),
  );
}

/** Drive the audience through the sender the use case passes, then complete (or not). */
function drive(options: { complete: boolean }) {
  broadcast.runDigestBroadcast.mockImplementation(async (params: {
    sendToRecipient: (r: (typeof audience)[number]) => Promise<string>;
    onComplete: () => Promise<void>;
  }) => {
    let sent = 0;
    let suppressed = 0;
    for (const recipient of audience) {
      const outcome = await params.sendToRecipient(recipient);
      if (outcome === 'suppressed') suppressed += 1;
      else sent += 1;
    }
    if (options.complete) await params.onComplete();
    return { recipients: audience.length, sent, suppressed, failed: 0, complete: options.complete };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  repo = new FakeBriefRepo();
  prefs.canSendLifecycleEmail.mockImplementation(async (_env: unknown, _db: unknown, to: string) => to !== 'out@example.test');
});

describe('broadcastDailyBrief', () => {
  it('mails the latest issue under run key ai-brief:<date> in the digests category, suppressing opted-out users', async () => {
    await publish('2026-12-04');
    drive({ complete: true });

    const result = await broadcastDailyBrief(env, db, { repo, now: NOW });

    expect(broadcast.runDigestBroadcast.mock.calls[0]![0]).toMatchObject({ runKey: 'ai-brief:2026-12-04', contentIds: ['issue-2026-12-04'] });
    expect(prefs.canSendLifecycleEmail.mock.calls.map((call) => call[3])).toEqual(['digests', 'digests']);
    expect(result).toMatchObject({ status: 'sent', date: '2026-12-04', recipients: 2, sent: 1, suppressed: 1, failed: 0, complete: true });

    // Only the consenting user was actually mailed, with the issue and the unsubscribe URL.
    expect(mail.sendDailyBriefEmail).toHaveBeenCalledTimes(1);
    const args = mail.sendDailyBriefEmail.mock.calls[0]!;
    expect(args[1]).toBe('in@example.test');
    expect(args[2]).toBe('In');
    expect(args[4]).toBe('https://app.test');
    expect(String(args[5])).toContain('/api/email-preferences/unsubscribe?token=');
    expect(args[6]).toBe('en');
  });

  it('sets emailed_at only after the whole audience was reached', async () => {
    await publish('2026-12-04');
    drive({ complete: true });
    await broadcastDailyBrief(env, db, { repo, now: NOW });
    expect(repo.issues.get('2026-12-04')?.emailedAt).toBe(NOW.toISOString());
  });

  it('regression: a run that stops on its send ceiling leaves emailed_at unset so it resumes', async () => {
    await publish('2026-12-04');
    drive({ complete: false });
    const result = await broadcastDailyBrief(env, db, { repo, now: NOW });
    expect(result.complete).toBe(false);
    expect(repo.issues.get('2026-12-04')?.emailedAt).toBeNull();
  });

  it('does nothing when there is no issue', async () => {
    expect(await broadcastDailyBrief(env, db, { repo, now: NOW })).toMatchObject({ status: 'no-issue', date: null });
    expect(broadcast.runDigestBroadcast).not.toHaveBeenCalled();
  });

  it('does nothing for an issue that was already emailed', async () => {
    await publish('2026-12-04');
    await repo.markIssueEmailed('issue-2026-12-04', NOW);
    const result = await broadcastDailyBrief(env, db, { repo, now: NOW });
    expect(result).toMatchObject({ status: 'already-emailed', date: '2026-12-04' });
    expect(broadcast.runDigestBroadcast).not.toHaveBeenCalled();
  });

  it('never mails a stale issue as if it were fresh', async () => {
    await publish('2026-12-01');
    const result = await broadcastDailyBrief(env, db, { repo, now: NOW });
    expect(MAX_EMAIL_AGE_DAYS).toBe(2);
    expect(result.status).toBe('no-issue');
    expect(broadcast.runDigestBroadcast).not.toHaveBeenCalled();
  });
});

describe('toEmailIssue / describeBriefEmail', () => {
  it('reduces an issue to what the template shows', async () => {
    await publish('2026-12-04');
    const issue = (await repo.latestPublishedIssue()) as IssueRecord;
    expect(toEmailIssue(issue)).toEqual({
      date: '2026-12-04', headline: 'Headline', summary: 'Sum',
      items: [{ title: 'Title 1', url: 'https://example.test/1', category: 'agentic-ai', evidence: 'claim', summary: 'Summary 1' }],
      recommendations: [{ title: 'T', rationale: 'R' }],
    });
  });

  it('writes the sweep summary', () => {
    expect(describeBriefEmail({ status: 'no-issue', date: null, recipients: 0, sent: 0, suppressed: 0, failed: 0, complete: true })).toBe('no issue to email');
    expect(describeBriefEmail({ status: 'sent', date: '2026-12-04', recipients: 2, sent: 1, suppressed: 1, failed: 0, complete: true }))
      .toBe('issue 2026-12-04: recipients 2, sent 1, suppressed 1, failed 0, complete true');
  });
});
