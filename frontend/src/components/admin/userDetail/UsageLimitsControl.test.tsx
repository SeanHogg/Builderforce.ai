import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useToast } from '@/components/ToastProvider';
import { adminApi, type AdminUser } from '@/lib/adminApi';
import { UsageLimitsControl } from './UsageLimitsControl';

/** Copy is the passthrough key under the global next-intl mock (src/test/setup.ts). */
const K = 'admin.users.drawer.usageLimits';

const user = (over: Partial<AdminUser> = {}): AdminUser => ({
  id: 'user-1',
  email: 'ada@example.com',
  username: 'ada',
  displayName: 'Ada Lovelace',
  isSuperadmin: false,
  createdAt: '2026-01-02T03:04:05.000Z',
  accountType: 'standard',
  tenantCount: 1,
  ...over,
});

const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

describe('UsageLimitsControl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the stored setting and the server verdict', () => {
    render(<UsageLimitsControl user={user({ isSuperadmin: true, usageLimitsExempt: null, limitsExempt: true })} />);
    expect(screen.getByRole('group', { name: `${K}.title` })).toBeTruthy();
    expect(pressed(`${K}.options.default`)).toBe('true');
    expect(screen.getByRole('status').textContent).toBe(`${K}.currentExempt`);
    expect(screen.getByText(`${K}.help`)).toBeTruthy();
  });

  it('choosing Exempt saves true and shows the user as exempt', async () => {
    const spy = vi.spyOn(adminApi, 'setUserUsageLimits').mockResolvedValue();
    render(<UsageLimitsControl user={user({ usageLimitsExempt: null, limitsExempt: false })} />);
    expect(screen.getByRole('status').textContent).toBe(`${K}.currentEnforced`);

    fireEvent.click(screen.getByRole('button', { name: `${K}.options.exempt` }));

    expect(spy).toHaveBeenCalledWith('user-1', true);
    expect(pressed(`${K}.options.exempt`)).toBe('true');
    expect(screen.getByRole('status').textContent).toBe(`${K}.currentExempt`);
    await waitFor(() => expect(useToast().success).toHaveBeenCalledWith(`${K}.saved`));
  });

  it('choosing Enforced on a superadmin saves false and shows limits apply', async () => {
    const spy = vi.spyOn(adminApi, 'setUserUsageLimits').mockResolvedValue();
    render(<UsageLimitsControl user={user({ isSuperadmin: true, usageLimitsExempt: null, limitsExempt: true })} />);
    fireEvent.click(screen.getByRole('button', { name: `${K}.options.enforced` }));
    expect(spy).toHaveBeenCalledWith('user-1', false);
    expect(screen.getByRole('status').textContent).toBe(`${K}.currentEnforced`);
  });

  it('rolls back and reports the error when the save fails', async () => {
    vi.spyOn(adminApi, 'setUserUsageLimits').mockRejectedValue(new Error('boom'));
    render(<UsageLimitsControl user={user({ usageLimitsExempt: false, limitsExempt: false })} />);
    fireEvent.click(screen.getByRole('button', { name: `${K}.options.exempt` }));
    await waitFor(() => expect(pressed(`${K}.options.enforced`)).toBe('true'));
    expect(screen.getByRole('status').textContent).toBe(`${K}.currentEnforced`);
    expect(useToast().error).toHaveBeenCalled();
  });
});
