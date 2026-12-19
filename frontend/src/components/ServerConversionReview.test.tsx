import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ConversionReview } from './ServerConversionReview';

vi.mock('@/components/RoleGate', () => ({ RoleGate: ({ children }: { children: ReactNode }) => children }));

function review(guards: string[], verify: string) {
  const item = { name: 'srv-report', method: 'GET', path: '/api/report', snippet: '', guards, document: { verify } };
  render(<ConversionReview title="Proposals" items={[item]} approved={new Map()} onToggle={vi.fn()} disabled={false} />);
}

it('regression: a public proposal warns even if the original route had middleware', () => {
  review(['requireAuth'], 'none');
  expect(screen.getByTestId('server-conversion-guards')).toHaveTextContent('requireAuth');
  expect(screen.getByRole('note')).toHaveTextContent('ide.publish.server.publicHandler');
});

it('regression: a proposal with verification reports its check even when the original route had none', () => {
  review([], 'shared-secret');
  expect(screen.getByText(/ide\.publish\.server\.handlerVerification/)).toHaveTextContent('shared-secret');
  expect(screen.queryByRole('note')).toBeNull();
});
