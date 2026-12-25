import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSectionTour } from '@/components/onboarding/useSectionTour';
import { isConsentPromptOpen, setConsentPromptOpen, useConsentPromptOpen, writeConsent } from '@/lib/analyticsConsent';
import { CookieConsentManager } from './CookieConsentManager';

vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));

// Copy is the i18n key under the global next-intl mock (src/test/setup.ts).
const NECESSARY_ONLY = { name: 'cookieConsent.necessaryOnly' };

const saveChoice = () => writeConsent({
  version: 1, analytics: false, marketing: false, gpc: false, updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('CookieConsentManager publishes whether its card is on screen', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => act(() => setConsentPromptOpen(false)));

  it('publishes true while visible and false once a choice is made', () => {
    render(<CookieConsentManager />);
    expect(isConsentPromptOpen()).toBe(true);
    fireEvent.click(screen.getByRole('button', NECESSARY_ONLY));
    expect(screen.queryByRole('button', NECESSARY_ONLY)).toBeNull();
    expect(isConsentPromptOpen()).toBe(false);
  });

  it('never publishes true for a saved choice', () => {
    saveChoice();
    const seen: boolean[] = [];
    renderHook(() => { seen.push(useConsentPromptOpen()); });
    render(<CookieConsentManager />);
    expect(seen).not.toContain(true);
    expect(isConsentPromptOpen()).toBe(false);
  });

  it('publishes true again when the preferences are reopened', () => {
    saveChoice();
    render(<CookieConsentManager />);
    act(() => { window.dispatchEvent(new Event('builderforce:cookie-preferences')); });
    expect(screen.getByRole('button', NECESSARY_ONLY)).toBeInTheDocument();
    expect(isConsentPromptOpen()).toBe(true);
  });

  it('publishes false on unmount', () => {
    const { unmount } = render(<CookieConsentManager />);
    expect(isConsentPromptOpen()).toBe(true);
    unmount();
    expect(isConsentPromptOpen()).toBe(false);
  });

  it('regression: a tour mounted in the same commit waits for the card, then offers', () => {
    function Tour() {
      const { phase } = useSectionTour({ sectionId: 'same-commit', version: 1, audienceId: 'guest' });
      return <output>{phase}</output>;
    }
    // The tour comes first, so its effects run before the card's within each effect phase.
    render(<><Tour /><CookieConsentManager /></>);
    expect(screen.getByRole('status')).toHaveTextContent('idle');
    fireEvent.click(screen.getByRole('button', NECESSARY_ONLY));
    expect(screen.getByRole('status')).toHaveTextContent('offer');
  });
});
