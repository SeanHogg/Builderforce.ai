import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { meterDefinition, type MeterSnapshot } from '@builderforce/consumption-contract';

vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((key: string) => key, { has: () => true }),
  useLocale: () => 'en',
}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/lib/useConsumption', () => ({ useConsumption: () => null }));

import { ConsumptionMeterCard } from './UsageMeter';

describe('UsageMeter credit and container-minute meters', () => {
  it('regression: the registry declares ai_credits and container_minutes', () => {
    expect(meterDefinition('ai_credits')?.unitKind).toBe('credits');
    expect(meterDefinition('container_minutes')?.unitKind).toBe('minutes');
  });

  it('regression: ai_credits renders whole credits, never abbreviated', () => {
    const meter: MeterSnapshot = { key: 'ai_credits', unit: 'credits', used: 1_500, limit: 5_000, unlimited: false, remaining: 3_500, percentUsed: 30 };
    const { container } = render(<ConsumptionMeterCard usageOnly meter={meter} isFree={false} />);
    expect(container.textContent).toContain('1,500');
    expect(container.textContent).not.toContain('1.5K');
  });

  it('titles container_minutes by its registry label key', () => {
    const meter: MeterSnapshot = { key: 'container_minutes', unit: 'minutes', used: 12, limit: 60, unlimited: false, remaining: 48, percentUsed: 20 };
    const { container } = render(<ConsumptionMeterCard meter={meter} isFree={false} />);
    expect(container.textContent).toContain('usageMeter.meter.container_minutes');
  });
});
