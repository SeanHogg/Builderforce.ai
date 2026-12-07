import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { adminTenantDetailApi, type BillingHistoryRow } from '@/lib/adminTenantDetailApi';
import RefundDialog from './RefundDialog';

const row: BillingHistoryRow = {
  id: 'charge:ch_1', source: 'stripe', kind: 'one_off_payment', occurredAt: '2026-12-01T00:00:00.000Z', denomination: null,
  amount: 2_000, currency: 'usd', status: 'succeeded', refundedCents: 0, refundable: true, remainingRefundableCents: 2_000,
  paymentRef: 'pi_1', description: null, clawback: { denomination: 'ai_credits', units: 500, rule: 'pack' },
};

describe('RefundDialog', () => {
  it('previews the pro-rata clawback, needs the typed confirmation, and sends one nonce per dialog', async () => {
    const refund = vi.spyOn(adminTenantDetailApi, 'refund').mockResolvedValue({ refundId: 're_1', status: 'succeeded', amountCents: 1_000, paymentRef: 'pi_1' });
    const onRefunded = vi.fn();
    render(<RefundDialog tenantId={7} workspaceName="Acme" row={row} onClose={vi.fn()} onRefunded={onRefunded} />);
    const [amount, confirm] = screen.getAllByRole('textbox');
    fireEvent.change(amount!, { target: { value: '10.00' } });
    expect(screen.getByTestId('refund-clawback').textContent).toMatch(/clawbackPack .*250/);
    const submit = screen.getByRole('button', { name: /refund\.submit/ });
    expect(submit).toBeDisabled();
    fireEvent.change(confirm!, { target: { value: 'Acme' } });
    fireEvent.click(submit);
    await vi.waitFor(() => expect(onRefunded).toHaveBeenCalled());
    expect(refund).toHaveBeenCalledWith(7, expect.objectContaining({ paymentRef: 'pi_1', amountCents: 1_000, reason: 'requested_by_customer', nonce: expect.any(String) }));
  });
});
