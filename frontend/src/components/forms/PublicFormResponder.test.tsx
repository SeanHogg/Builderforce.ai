import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { submitPublicForm } from '@/lib/founderOpsApi';
import { PublicFormResponder } from './PublicFormResponder';

vi.mock('@/lib/founderOpsApi', () => ({
  publicForm: async () => ({
    form: {
      status: 'open', title: 'Survey', audience: 'anyoneWithLink', anonymous: true,
      questions: ['csat', 'nps'].map(type => ({ id: type, type, label: type, required: true })),
    },
  }),
  submitPublicForm: vi.fn(async () => ({ confirmationMessage: 'Saved' })),
}));

it('renders CSAT from 1 to 5 and accepts zero as an explicit NPS response', async () => {
  render(<PublicFormResponder slug="survey" />);
  const csat = within(await screen.findByRole('radiogroup', { name: 'csat' }));
  const nps = within(screen.getByRole('radiogroup', { name: 'nps' }));
  expect(csat.getAllByRole('radio')).toHaveLength(5);
  expect(nps.getAllByRole('radio')).toHaveLength(11);
  expect(nps.getByRole('radio', { name: '0' })).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(csat.getByRole('radio', { name: '5' }));
  fireEvent.click(nps.getByRole('radio', { name: '0' }));
  fireEvent.click(screen.getByRole('button'));
  await screen.findByText('Saved');
  expect(submitPublicForm).toHaveBeenCalledWith('survey', { csat: 5, nps: 0 }, undefined);
});
