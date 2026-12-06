import { describe, expect, it } from 'vitest';
import { upgradeHref } from './upgradeHref';

describe('upgradeHref', () => {
  it('builds the pricing deep link for a target plan', () => {
    expect(upgradeHref('pro')).toBe('/pricing?upgrade=pro');
    expect(upgradeHref('teams')).toBe('/pricing?upgrade=teams');
  });

  it('falls back to the plain pricing page with no plan', () => {
    expect(upgradeHref()).toBe('/pricing');
    expect(upgradeHref(null)).toBe('/pricing');
  });

  it('regression: the six hand-built upgrade URLs now come from this helper', async () => {
    const { readFileSync } = await import('node:fs');
    const files = [
      'app/marketplace/ModelsExplorer.tsx',
      'components/brain/BrainErrorBanner.tsx',
      'components/chat-input/useComposerAccount.ts',
      'components/insights/UpgradeGate.tsx',
      'lib/modelCatalog.ts',
      'lib/usePlanSummary.ts',
    ];
    for (const file of files) {
      expect(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), file).not.toMatch(/pricing\?upgrade=/);
    }
  });
});
