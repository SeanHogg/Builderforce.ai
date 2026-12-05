import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The brief broadcast over the REAL `sendLifecycleEmail` (so the `digests` consent gate is exercised) with
 * the audience loop, the preference read and the template stubbed. `digestBroadcast` and `releaseDigest`
 * have their own tests; here: which issue, which category, and when `emailed_at` is stamped.
 */
const broadcast = vi.hoisted(() => ({ runDigestBroadcast: vi.fn(), lastCursorForKeyPrefix: vi.fn(async () => null as string | null) }));
vi.mock('../email/digestBroadcast', () => broadcast);

const prefs = vi.hoisted(() => ({ canSendLifecycleEmail: vi.fn(), getEmailPreferencesBatch: vi.fn() }));
vi.mock('../email/emailPreferences', async (orig) => ({
  ...(await orig<typeof import('../email/emailPreferences')>()),
  canSendLifecycleEmail: prefs.canSendLifecycleEmail,
  getEmailPreferencesBatch: prefs.getEmailPreferencesBatch,
}));
vi.mock('../email/emailLocaleResolver', () => ({ resolveEmailLocale: vi.fn(async () => 'en') }));

const mail = vi.hoisted(() => ({ sendDailyBriefEmail: vi.fn(async (..._args: unknown[]) => {}) }));
vi.mock('../../infrastructure/email/dailyBriefEmail', () => mail);

import type { IssueRecord } from './briefPorts';
import { FakeBriefRepo, storedItem } from './briefRepoFake.testUtil';
import {
  BRIEF_EMAIL_DEFAULT_DAILY_CAP,
  BRIEF_EMAIL_SENDS_PER_BATCH,
  broadcastDailyBrief,
  briefEmailDailyCap,
  describeBriefEmail,
  toEmailIssue,
} from './sendDailyBriefEmail';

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

  it('regression: reports the sends THIS call attempted, not the run\'s cumulative recipient count', async () => {
    await publish('2026-12-04');
    // A resumed run: the broadcast reports 40 recipients over the day, but this call only mailed the 2-user page.
    broadcast.runDigestBroadcast.mockImplementation(async (params: {
      sendToRecipient: (r: (typeof audience)[number]) => Promise<string>;
    }) => {
      for (const recipient of audience) await params.sendToRecipient(recipient);
      return { recipients: 40, sent: 39, suppressed: 1, failed: 0, complete: false };
    });
    const result = await broadcastDailyBrief(env, db, { repo, now: NOW });
    expect(result.recipients).toBe(40);
    expect(result.attempted).toBe(2);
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
    expect(result.status).toBe('no-issue');
    expect(broadcast.runDigestBroadcast).not.toHaveBeenCalled();
  });
});

describe('broadcastDailyBrief: free-tier limits', () => {
  it('regression: sends at most 8 per call (one batch) under the default daily cap of 90, rotating after the previous day\'s cursor', async () => {
    await publish('2026-12-04');
    broadcast.lastCursorForKeyPrefix.mockResolvedValueOnce('u-prev');
    broadcast.runDigestBroadcast.mockResolvedValue({ recipients: 8, sent: 8, suppressed: 0, failed: 0, complete: false });

    await broadcastDailyBrief(env, db, { repo, now: NOW });

    expect(BRIEF_EMAIL_SENDS_PER_BATCH).toBe(8);
    expect(BRIEF_EMAIL_DEFAULT_DAILY_CAP).toBe(90);
    expect(broadcast.lastCursorForKeyPrefix).toHaveBeenCalledWith(db, 'ai-brief:', 'ai-brief:2026-12-04');
    expect(broadcast.runDigestBroadcast.mock.calls[0]![0]).toMatchObject({
      maxSends: 8,
      totalSendCap: 90,
      startAfterUserId: 'u-prev',
    });
  });

  it('regression: a new day\'s run abandons any earlier ai-brief:* run that is still open', async () => {
    await publish('2026-12-04');
    broadcast.runDigestBroadcast.mockResolvedValue({ recipients: 0, sent: 0, suppressed: 0, failed: 0, complete: false });
    await broadcastDailyBrief(env, db, { repo, now: NOW });
    expect(broadcast.runDigestBroadcast.mock.calls[0]![0]).toMatchObject({ abandonStaleKeyPrefix: 'ai-brief:' });
  });

  it('regression: emailed_at is set when the daily cap is reached, and the summary says so', async () => {
    await publish('2026-12-04');
    broadcast.runDigestBroadcast.mockImplementation(async (params: { onCapReached: () => Promise<void> }) => {
      await params.onCapReached();
      return { recipients: 90, sent: 90, suppressed: 0, failed: 0, complete: false, capReached: true };
    });

    const result = await broadcastDailyBrief(env, db, { repo, now: NOW });

    expect(repo.issues.get('2026-12-04')?.emailedAt).toBe(NOW.toISOString());
    expect(describeBriefEmail(result)).toContain('(daily cap reached)');
  });

  it('regression: only TODAY\'s issue is mailed, never yesterday\'s', async () => {
    await publish('2026-12-03');
    const result = await broadcastDailyBrief(env, db, { repo, now: NOW });
    expect(result.status).toBe('no-issue');
    expect(broadcast.runDigestBroadcast).not.toHaveBeenCalled();
  });

  it('reads AI_BRIEF_EMAIL_DAILY_CAP, falling back to 90 when unset, negative or not a number', () => {
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: '40' })).toBe(40);
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: '0' })).toBe(0);
    expect(briefEmailDailyCap({})).toBe(90);
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: '-5' })).toBe(90);
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: 'lots' })).toBe(90);
  });

  it('regression: a BLANK or whitespace-only AI_BRIEF_EMAIL_DAILY_CAP falls back to 90 (not 0, which would send nothing)', () => {
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: '' })).toBe(90);
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: '   ' })).toBe(90);
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: '\n' })).toBe(90);
    // A padded real number still counts, and an explicit 0 still means "send nothing".
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: ' 25 ' })).toBe(25);
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: '0' })).toBe(0);
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: 'NaN' })).toBe(90);
    expect(briefEmailDailyCap({ AI_BRIEF_EMAIL_DAILY_CAP: 'Infinity' })).toBe(90);
  });
});

describe('broadcastDailyBrief: batched consent', () => {
  const consent = (overrides: Record<string, unknown> = {}) => ({ productUpdates: true, onboardingTips: true, digests: true, unsubscribedAll: false, ...overrides });

  /** Drive the audience like `runDigestBroadcast` does: resolve the batch's state first, then send. */
  function driveBatched() {
    broadcast.runDigestBroadcast.mockImplementation(async (params: {
      prepareBatch: (batch: typeof audience) => Promise<void>;
      sendToRecipient: (r: (typeof audience)[number]) => Promise<string>;
    }) => {
      await params.prepareBatch(audience);
      let sent = 0;
      let suppressed = 0;
      for (const recipient of audience) {
        if ((await params.sendToRecipient(recipient)) === 'suppressed') suppressed += 1;
        else sent += 1;
      }
      return { recipients: audience.length, sent, suppressed, failed: 0, complete: false };
    });
  }

  it('regression: the batch\'s consent is ONE query, an opted-out user is not sent, and no per-recipient preference read happens', async () => {
    await publish('2026-12-04');
    prefs.getEmailPreferencesBatch.mockResolvedValue(new Map([
      ['in@example.test', consent()],
      ['out@example.test', consent({ digests: false })],
    ]));
    driveBatched();

    const result = await broadcastDailyBrief(env, db, { repo, now: NOW });

    expect(prefs.getEmailPreferencesBatch).toHaveBeenCalledTimes(1);
    expect(prefs.getEmailPreferencesBatch).toHaveBeenCalledWith(db, ['in@example.test', 'out@example.test']);
    expect(prefs.canSendLifecycleEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({ sent: 1, suppressed: 1 });
    expect(mail.sendDailyBriefEmail).toHaveBeenCalledTimes(1);
    expect(mail.sendDailyBriefEmail.mock.calls[0]![1]).toBe('in@example.test');
  });

  it('regression: a global unsubscribe wins over the digests flag in the batched path too', async () => {
    await publish('2026-12-04');
    prefs.getEmailPreferencesBatch.mockResolvedValue(new Map([
      ['in@example.test', consent({ unsubscribedAll: true })],
      ['out@example.test', consent()],
    ]));
    driveBatched();
    await broadcastDailyBrief(env, db, { repo, now: NOW });
    expect(mail.sendDailyBriefEmail.mock.calls.map((call) => call[1])).toEqual(['out@example.test']);
  });

  it('a recipient missing from the resolved batch falls back to the ordinary per-recipient gate (never silently allowed)', async () => {
    await publish('2026-12-04');
    prefs.getEmailPreferencesBatch.mockResolvedValue(new Map());
    driveBatched();
    await broadcastDailyBrief(env, db, { repo, now: NOW });
    // Not in the map -> the per-recipient fallback runs (the mocked gate allows `in`, refuses `out`).
    expect(mail.sendDailyBriefEmail.mock.calls.map((call) => call[1])).toEqual(['in@example.test']);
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
