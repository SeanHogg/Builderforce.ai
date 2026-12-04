import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: { isAuthenticated: false, authReady: true } as { isAuthenticated: boolean; authReady: boolean },
  get: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => mocks.auth }));
vi.mock('@/lib/emailPreferencesApi', () => ({
  emailPreferencesApi: { get: mocks.get, update: mocks.update },
}));

import { BriefEmailToggle } from './BriefEmailToggle';

const prefs = (digests: boolean, unsubscribedAll = false) => ({
  preferences: { productUpdates: true, onboardingTips: true, digests, unsubscribedAll },
});

describe('BriefEmailToggle', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.update.mockReset();
    mocks.auth.isAuthenticated = false;
    mocks.auth.authReady = true;
  });

  it('shows a sign-up prompt to a guest and never reads preferences', () => {
    render(<BriefEmailToggle />);
    expect(screen.getByText('aiBrief.email.guestPrompt')).toBeTruthy();
    expect(screen.getByText('aiBrief.email.createAccount').closest('a')?.getAttribute('href')).toBe('/register');
    expect(screen.queryByRole('switch')).toBeNull();
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('renders nothing until the session is known', () => {
    mocks.auth.authReady = false;
    const { container } = render(<BriefEmailToggle />);
    expect(container.innerHTML).toBe('');
  });

  it('writes the digests preference when a signed-in user switches it off', async () => {
    mocks.auth.isAuthenticated = true;
    mocks.get.mockResolvedValue(prefs(true));
    mocks.update.mockResolvedValue(prefs(false));
    render(<BriefEmailToggle />);

    const toggle = await screen.findByRole('switch');
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-checked')).toBe('false'); // optimistic
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ digests: false }));
  });

  it('rolls back and shows a localized error when the save fails', async () => {
    mocks.auth.isAuthenticated = true;
    mocks.get.mockResolvedValue(prefs(true));
    mocks.update.mockRejectedValue(new Error('nope'));
    render(<BriefEmailToggle />);

    const toggle = await screen.findByRole('switch');
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(toggle);

    expect((await screen.findByRole('alert')).textContent).toBe('aiBrief.email.error');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
  });
});
