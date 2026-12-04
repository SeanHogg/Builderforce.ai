import { describe, expect, it, vi } from 'vitest';

const brief = vi.hoisted(() => ({ runDailyBriefSweep: vi.fn(async () => 'fetched 142, new 48, assessed 46, issue 2026-12-04 (12 items)') }));
vi.mock('./application/aiBrief/runDailyBriefSweep', () => brief);

const email = vi.hoisted(() => ({
  broadcastDailyBrief: vi.fn(async () => ({ status: 'no-issue', date: null, recipients: 0, sent: 0, suppressed: 0, failed: 0, complete: true })),
  describeBriefEmail: vi.fn(() => 'no issue to email'),
}));
vi.mock('./application/aiBrief/sendDailyBriefEmail', () => email);

import { AI_BRIEF_SWEEPS } from './cronSweeps.aiBrief';
import { CRON_SWEEPS } from './cronSweeps';

const byKey = (key: string) => AI_BRIEF_SWEEPS.find((sweep) => sweep.key === key)!;

describe('AI_BRIEF_SWEEPS', () => {
  it('declares ai-brief daily and ai-brief-email daily AFTER it', () => {
    expect(byKey('ai-brief')).toMatchObject({ cadence: 'daily' });
    expect(byKey('ai-brief-email')).toMatchObject({ cadence: 'daily', after: 'ai-brief' });
  });

  it('is part of the one CRON_SWEEPS registry', () => {
    const keys = CRON_SWEEPS.map((sweep) => sweep.key);
    expect(keys).toContain('ai-brief');
    expect(keys).toContain('ai-brief-email');
  });

  it('ai-brief returns the use case summary line', async () => {
    const summary = await byKey('ai-brief').run({ env: {} as never, db: {} as never, budget: {} as never });
    expect(summary).toBe('fetched 142, new 48, assessed 46, issue 2026-12-04 (12 items)');
  });

  it('ai-brief-email returns the broadcast summary line, even on a quiet day', async () => {
    const summary = await byKey('ai-brief-email').run({ env: {} as never, db: {} as never, budget: {} as never });
    expect(email.broadcastDailyBrief).toHaveBeenCalledTimes(1);
    expect(summary).toBe('no issue to email');
  });
});
