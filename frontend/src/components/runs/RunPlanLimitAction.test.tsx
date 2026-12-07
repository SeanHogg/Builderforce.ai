import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string) => key,
}));

import { RunPlanLimitAction } from './RunPlanLimitAction';
import { closePlanLimitWall, planLimitWallSnapshot } from '@/lib/planLimitWallStore';

afterEach(() => { act(() => closePlanLimitWall()); });

describe('RunPlanLimitAction', () => {
  it('regression: a run failed with container_minutes_exhausted offers the plan-limit wall', () => {
    render(<RunPlanLimitAction message="container_minutes_exhausted: This run needs a shell, but the workspace has used its container minutes." />);
    expect(planLimitWallSnapshot()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'action' }));
    const shown = planLimitWallSnapshot()?.error;
    expect(shown?.code).toBe('container_minutes_exhausted');
    expect(shown?.actions).toEqual(['buy_credits', 'upgrade']);
  });

  it('renders nothing for a failure that carries no plan-limit code', () => {
    const { container } = render(<RunPlanLimitAction message="Cloud dispatch failed before any executor took the run" />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing without a message', () => {
    const { container } = render(<RunPlanLimitAction message={undefined} />);
    expect(container.firstChild).toBeNull();
  });
});
