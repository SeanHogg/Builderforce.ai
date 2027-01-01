// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/personaCadenceApi', () => ({ workforcePlanApi: { get: () => new Promise(() => {}) } }));
vi.mock('@/i18n/useErrorMessage', () => ({ useErrorMessage: () => (error: Error) => error.message }));
vi.mock('@/components/RoleGate', () => ({
  RoleGate: ({ capability, children }: { capability: string; children: React.ReactNode }) => <div data-testid="role-gate" data-capability={capability}>{children}</div>,
}));

import { WorkforcePlanView } from './WorkforcePlanView';

describe('the workforce plan', () => {
  it('regression: carries its own role gate, so the Team tab is gated exactly as the page is', () => {
    render(<WorkforcePlanView />);
    const gate = screen.getByTestId('role-gate');
    expect(gate).toHaveAttribute('data-capability', 'insights.engineering');
    expect(gate).toHaveTextContent('workforcePlan.loading');
  });
});
