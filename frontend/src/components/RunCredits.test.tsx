import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string, values?: Record<string, unknown>) => (values ? `${key}|${values.credits}` : key),
}));

import { CreditEstimate, RunCredits } from './RunCredits';

describe('RunCredits', () => {
  it('regression: per-run cost renders the credits the API charged', () => {
    const { container } = render(<RunCredits credits={1500} />);
    expect(container.textContent).toBe('charged|1,500');
  });

  it('shows nothing for 0, absent or negative credits', () => {
    for (const credits of [0, undefined, null, -3]) {
      const { container, unmount } = render(<RunCredits credits={credits} />);
      expect(container.textContent).toBe('');
      unmount();
    }
  });

  it('an Auto turn reads "included" instead of a number', () => {
    const { container } = render(<RunCredits credits={0} auto />);
    expect(container.textContent).toBe('autoIncluded');
  });
});

describe('CreditEstimate', () => {
  it('shows the backend estimate and hides when none is quoted', () => {
    const quoted = render(<CreditEstimate credits={42} />);
    expect(quoted.container.textContent).toBe('estimate|42');
    quoted.unmount();
    const absent = render(<CreditEstimate credits={null} />);
    expect(absent.container.textContent).toBe('');
  });
});
