import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { METER_REGISTRY, type MeterSnapshot } from '@builderforce/consumption-contract';

vi.mock('next-intl', () => ({
  useLocale: () => 'de',
  useTranslations: () => Object.assign((key: string) => key, { has: () => true }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/lib/useConsumption', () => ({ useConsumption: () => null }));

import { ConsumptionMeterCard } from './UsageMeter';

function meter(key: MeterSnapshot['key'], unit: MeterSnapshot['unit'], overrides: Partial<MeterSnapshot> = {}): MeterSnapshot {
  return { key, unit, used: 1_500, limit: 50_000, unlimited: false, remaining: 48_500, percentUsed: 3, ...overrides };
}

describe('UsageMeter renders from the meter registry', () => {
  it('regression: each registry meter is titled by its registry label key', () => {
    for (const definition of METER_REGISTRY) {
      const { container, unmount } = render(
        <ConsumptionMeterCard meter={meter(definition.key, definition.unit)} isFree />,
      );
      expect(container.textContent, definition.key).toContain(definition.labelKey);
      unmount();
    }
  });

  it('regression: a bytes-kind meter formats as bytes and a count-kind meter as a plain count', () => {
    // regression: one byte format everywhere (2026-12-16) — 2 GiB reads "2.0 GB" through the shared formatter.
    const bytes = render(<ConsumptionMeterCard usageOnly meter={meter('ingestion', 'bytes', { used: 2 * 1024 ** 3 })} isFree />);
    expect(bytes.container.textContent).toContain('2.0 GB');
    bytes.unmount();

    // The same magnitude on a count meter must NOT read as bytes, whatever its wire unit: it is
    // the locale's compact count (this file renders as `de`), never a hand-built "2000M".
    const count = render(<ConsumptionMeterCard usageOnly meter={meter('cloud_runs', 'runs', { used: 2_000_000_000 })} isFree />);
    expect(count.container.textContent).toMatch(/2\sMrd\./);
    expect(count.container.textContent).not.toContain('2000M');
    expect(count.container.textContent).not.toContain('GB');
  });
});

describe('UsageMeter credit formatting', () => {
  it('regression: a credits meter groups digits with the active locale, not the browser default', () => {
    const credits = render(<ConsumptionMeterCard usageOnly meter={meter('ai_credits', 'credits', { used: 12_345 })} isFree />);
    expect(credits.container.textContent).toContain('12.345');
    expect(credits.container.textContent).not.toContain('12,345');
  });
});
