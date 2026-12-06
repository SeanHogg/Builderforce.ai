import { describe, expect, it } from 'vitest';
import { buildUpgradeCopy } from './pendingAgentsUpgradeEmail';
import { PLAN_NAME } from '../../infrastructure/email/planChangeEmailTemplates';

describe('buildUpgradeCopy plan names (B8)', () => {
  it('regression: the next plan is named from the one plan-name table, not typed into the sentence', () => {
    const free = buildUpgradeCopy({ pendingAgents: 1, reason: 'daily_exhausted', effectivePlan: 'free' }).upgradeHint;
    const pro = buildUpgradeCopy({ pendingAgents: 1, reason: 'daily_exhausted', effectivePlan: 'pro' }).upgradeHint;
    expect(free).toContain(PLAN_NAME.pro);
    expect(pro).toContain(PLAN_NAME.teams);
  });

  it('states no limit number and no hard-coded "Upgrade to <plan>" pitch', () => {
    for (const effectivePlan of ['free', 'pro', 'teams'] as const) {
      const { upgradeHint } = buildUpgradeCopy({ pendingAgents: 3, reason: 'daily_exhausted', effectivePlan });
      expect(upgradeHint).not.toMatch(/Upgrade to (Pro|Teams)/);
      expect(upgradeHint).not.toMatch(/\d/);
    }
  });
});
