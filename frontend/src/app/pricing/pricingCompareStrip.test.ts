import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SOURCE = fs.readFileSync(path.join(__dirname, 'PricingPageClient.tsx'), 'utf8');

describe('regression: the pricing page carries the "How we compare" price strip', () => {
  it('mounts the shared ComparePricing component, not a page-local table', () => {
    expect(SOURCE).toMatch(/from '@\/components\/comparePricing\/ComparePricing'/);
    expect(SOURCE).toMatch(/<ComparePricing arena="agentic" \/>/);
  });

  it('places it below the plan table', () => {
    expect(SOURCE.indexOf('<ComparePricing')).toBeGreaterThan(SOURCE.indexOf('<PlanComparisonTable'));
  });

  it('types no vendor or Builderforce price of its own', () => {
    expect(SOURCE).not.toMatch(/competitorPricing/);
  });
});
