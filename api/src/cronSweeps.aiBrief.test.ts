import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const brief = vi.hoisted(() => ({
  runBriefManually: vi.fn(async () => 'collect: 4 sources | assess: stored 10 [more stages remain]'),
}));
vi.mock('./buildDailyBrief', () => brief);

import { AI_BRIEF_SWEEPS } from './cronSweeps.aiBrief';
import { CRON_SWEEPS } from './cronSweeps';
import { CADENCE_BY_CRON, CRON_CADENCES, cadenceForCron, resolveCronTarget, sweepsForCadence } from './application/runtime/cronSweepRunner';

describe('AI_BRIEF_SWEEPS', () => {
  it('declares exactly ONE entry, ai-brief (the email is a stage of the same machine)', () => {
    expect(AI_BRIEF_SWEEPS.map((sweep) => sweep.key)).toEqual(['ai-brief']);
  });

  it('is part of the one CRON_SWEEPS registry, with no separate email entry', () => {
    const keys = CRON_SWEEPS.map((sweep) => sweep.key);
    expect(keys).toContain('ai-brief');
    expect(keys).not.toContain('ai-brief-email');
  });

  it('"Run now" runs the staged machine and returns its summary line', async () => {
    const summary = await AI_BRIEF_SWEEPS[0]!.run({ env: {} as never, db: {} as never, budget: {} as never });
    expect(brief.runBriefManually).toHaveBeenCalledTimes(1);
    expect(summary).toBe('collect: 4 sources | assess: stored 10 [more stages remain]');
  });

  it('regression: the entry is cadence manual, so NO cron expression - the 09:00 UTC daily included - resolves it', () => {
    expect(AI_BRIEF_SWEEPS[0]!.cadence).toBe('manual');
    expect(Object.values(CADENCE_BY_CRON)).not.toContain('manual');

    // Every cron the registry maps, every cron wrangler.toml declares, and the fallback for anything else.
    const wrangler = readFileSync(resolve(__dirname, '..', 'wrangler.toml'), 'utf8');
    const declared = [...wrangler.matchAll(/crons\s*=\s*\[([^\]]*)\]/g)]
      .flatMap((match) => [...match[1]!.matchAll(/"([^"]+)"/g)].map((quoted) => quoted[1]!));
    const expressions = [...new Set([...Object.keys(CADENCE_BY_CRON), ...declared, '*/5 * * * *', '', undefined as unknown as string])];
    for (const expr of expressions) {
      const dispatched = sweepsForCadence(CRON_SWEEPS, cadenceForCron(expr)).map((sweep) => sweep.key);
      expect(dispatched, `cron ${JSON.stringify(expr)}`).not.toContain('ai-brief');
    }
    expect(declared.length).toBeGreaterThan(0);
  });

  it('regression: an operator can still force it - by key, by the manual group, or with all', () => {
    expect(CRON_CADENCES).toContain('manual');
    expect(resolveCronTarget(CRON_SWEEPS, 'ai-brief')?.sweeps.map((s) => s.key)).toEqual(['ai-brief']);
    expect(resolveCronTarget(CRON_SWEEPS, 'manual')?.sweeps.map((s) => s.key)).toContain('ai-brief');
    expect(resolveCronTarget(CRON_SWEEPS, 'all')?.sweeps.map((s) => s.key)).toContain('ai-brief');
  });
});
