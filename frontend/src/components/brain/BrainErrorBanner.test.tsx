import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { BrainErrorBanner } from './BrainErrorBanner';
import * as cardValidation from '@/lib/useCardValidation';
import { downloadBrowserModel } from '@/lib/brain/downloadBrowserModel';

vi.mock('@/lib/useCardValidation');
vi.mock('@/lib/brain/downloadBrowserModel', () => ({ downloadBrowserModel: vi.fn(async () => undefined) }));

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

/**
 * The presentation (verdict → which remedy) is the SHARED brain-ui banner's job and
 * is tested there. What's web-specific — and what these tests pin — is the wiring:
 * an upgrade routes to pricing, a card block drives the $0 SetupIntent flow rather
 * than linking to a `/billing` page that does not exist, and an ordinary failure is
 * never dressed up as a paywall.
 *
 * Copy is the passthrough key under the global next-intl mock (src/test/setup.ts).
 */
const startCardValidation = vi.fn();

describe('BrainErrorBanner', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(cardValidation, 'useStartCardValidation').mockReturnValue({
      start: startCardValidation,
      busy: false,
      error: null,
    });
  });

  it('renders nothing without an error', () => {
    const { container } = render(<BrainErrorBanner composerId="test-composer" error="" action={null} onDismiss={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('offers no remedy for a failure that is not an entitlement problem', () => {
    const { getByRole } = render(
      <BrainErrorBanner composerId="test-composer" error="Something broke" action={null} onDismiss={vi.fn()} />,
    );
    const alert = getByRole('alert');
    expect(alert.textContent).toContain('Something broke');
    // Dismiss only.
    expect(alert.querySelectorAll('button')).toHaveLength(1);
  });

  it('routes to pricing on an upgrade verdict', () => {
    const { getByText } = render(
      <BrainErrorBanner composerId="test-composer" error="Plan limit reached" action={{ kind: 'upgrade' }} onDismiss={vi.fn()} />,
    );
    fireEvent.click(getByText('common.upgrade'));
    expect(push).toHaveBeenCalledWith('/pricing?upgrade=pro');
  });

  it('names the required plan when the server supplied one', () => {
    const { getByText } = render(
      <BrainErrorBanner composerId="test-composer"
        error="Requires a paid plan"
        action={{ kind: 'upgrade', requiredPlan: 'pro' }}
        onDismiss={vi.fn()}
      />,
    );
    // The plan-specific CTA wins over the generic one, and names the plan the
    // server asked for (the test i18n stub appends interpolated values).
    expect(getByText(/brain\.upgradeToPlan Pro/)).toBeTruthy();
  });

  it('starts card validation instead of navigating on a card verdict', () => {
    const { getByText } = render(
      <BrainErrorBanner composerId="test-composer" error="Card required" action={{ kind: 'validate_card' }} onDismiss={vi.fn()} />,
    );
    fireEvent.click(getByText('brain.addCard'));
    expect(startCardValidation).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
  });

  it('shows a card-validation failure next to the error it was meant to fix', () => {
    vi.spyOn(cardValidation, 'useStartCardValidation').mockReturnValue({
      start: startCardValidation,
      busy: false,
      error: 'Card declined',
    });
    const { getByRole } = render(
      <BrainErrorBanner composerId="test-composer" error="Card required" action={{ kind: 'validate_card' }} onDismiss={vi.fn()} />,
    );
    expect(getByRole('alert').textContent).toContain('Card declined');
  });

  it('falls back to localized copy when a failure carries no quotable message', () => {
    vi.spyOn(cardValidation, 'useStartCardValidation').mockReturnValue({
      start: startCardValidation,
      busy: false,
      error: '',
    });
    const { getByRole } = render(
      <BrainErrorBanner composerId="test-composer" error="Card required" action={{ kind: 'validate_card' }} onDismiss={vi.fn()} />,
    );
    expect(getByRole('alert').textContent).toContain('brain.cardValidationFailed');
  });

  it('offers no reconnect button (web redirects to sign-in globally)', () => {
    const { getByRole } = render(
      <BrainErrorBanner composerId="test-composer" error="Invalid or expired token" action={{ kind: 'auth' }} onDismiss={vi.fn()} />,
    );
    expect(getByRole('alert').querySelectorAll('button')).toHaveLength(1);
  });

  it('on no_local_model offers Switch to Hybrid, which moves the mode and then re-sends the refused turn', async () => {
    window.localStorage.setItem('bf_inference_mode_v1', 'local-only');
    // A live guest allowance, so the Hybrid opt-in needs no mint here.
    window.localStorage.setItem('bf_guest_token', 'guest-token');
    window.localStorage.setItem('bf_guest_token_exp', String(Date.now() + 3_600_000));
    const onDismiss = vi.fn();
    const onRetry = vi.fn();
    const { getByText } = render(
      <BrainErrorBanner composerId="test-composer" error="no_local_model" action={{ kind: 'no_local_model' }} onDismiss={onDismiss} onRetry={onRetry} />,
    );
    expect(getByText('brain.noLocalModel')).toBeInTheDocument();
    expect(getByText('brain.downloadLocalModel')).toBeInTheDocument();
    fireEvent.click(getByText('brain.switchToHybrid'));
    expect(onDismiss).toHaveBeenCalled();
    await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
    expect(window.localStorage.getItem('bf_inference_mode_v1')).toBe('hybrid');
    window.localStorage.clear();
  });

  it('regression: the canvas banner offers Download for adapter_base_missing, downloading that ref', () => {
    const { getByText } = render(
      <BrainErrorBanner composerId="test-composer" error="adapter_base_missing: some/base-ref" action={{ kind: 'adapter_base_missing', model: 'some/base-ref' }} onDismiss={vi.fn()} />,
    );
    fireEvent.click(getByText(/brain\.downloadModel/));
    expect(downloadBrowserModel).toHaveBeenCalledWith('some/base-ref');
  });

  it('dismisses', () => {
    const onDismiss = vi.fn();
    const { getByLabelText } = render(
      <BrainErrorBanner composerId="test-composer" error="Something broke" action={null} onDismiss={onDismiss} />,
    );
    fireEvent.click(getByLabelText('common.dismiss'));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
