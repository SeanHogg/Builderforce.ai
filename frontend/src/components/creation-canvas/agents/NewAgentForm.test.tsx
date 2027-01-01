import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@/components/Select', () => ({ Select: (props: React.ComponentProps<'select'>) => <select {...props} /> }));
const calls = vi.hoisted(() => ({ create: vi.fn(), refresh: vi.fn(), assign: vi.fn() }));
vi.mock('@/lib/api', () => ({ createCloudAgent: calls.create }));
vi.mock('@/lib/team/useTeamRoster', () => ({ invalidateTeamRoster: calls.refresh }));
vi.mock('@/lib/sessionAgents/assignAgent', () => ({ assignSessionAgent: calls.assign }));
vi.mock('@/lib/sessionAgents/sessionRuns', () => ({ useSessionRuns: () => ({ runs: [] }) }));

import { NewAgentForm } from './NewAgentForm';
import { SessionAgentPicker } from './SessionAgentPicker';

const onDone = vi.fn();
const submit = () => screen.getByRole('button', { name: 'Create and assign' });

function fill() {
  render(<NewAgentForm sessionId="s1" onDone={onDone} onCancel={vi.fn()} />);
  expect(submit()).toBeDisabled();
  type();
}

function type() {
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Pricing analyst ' } });
  fireEvent.change(screen.getByLabelText('What it does'), { target: { value: 'Compare prices' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Area' }), { target: { value: 'measure' } });
}

beforeEach(() => {
  for (const call of [...Object.values(calls), onDone]) call.mockReset();
  calls.create.mockResolvedValue({ id: 'w-9', name: 'Pricing analyst' });
  calls.assign.mockResolvedValue({ already: false });
});
afterEach(cleanup);

it('regression: a new agent is made with its area, listed, and given its job here', async () => {
  fill();
  fireEvent.click(submit());
  await waitFor(() => expect(onDone).toHaveBeenCalledExactlyOnceWith('w-9'));
  expect(calls.create).toHaveBeenCalledExactlyOnceWith({ name: 'Pricing analyst', bio: 'Compare prices', area: 'measure' });
  expect(calls.refresh).toHaveBeenCalledOnce();
  expect(calls.assign).toHaveBeenCalledExactlyOnceWith('s1', expect.objectContaining({ kind: 'workforce', ref: 'w-9', area: 'measure' }), 'Compare prices');
});

it('regression: when only the assignment failed, trying again does not make a second agent', async () => {
  calls.assign.mockRejectedValueOnce(new Error('offline'));
  fill();
  fireEvent.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Pricing analyst was not assigned: offline');
  fireEvent.click(submit());
  await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  expect(calls.create).toHaveBeenCalledOnce();
});

it('regression: the form is usable again once the agent has its job', async () => {
  fill();
  fireEvent.click(submit());
  await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  await waitFor(() => expect(submit()).toBeEnabled());
  expect(screen.queryByText('Creating…')).toBeNull();
});

it('regression: cancelling after only the assignment failed says the agent is kept, and opening the form again goes on with it', async () => {
  calls.assign.mockRejectedValueOnce(new Error('offline'));
  render(<SessionAgentPicker sessionId="s1" options={[]} assigned={[]} canCreate onPick={onDone} />);
  fireEvent.click(screen.getByRole('button', { name: 'New agent' }));
  type();
  fireEvent.click(submit());
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByText('Pricing analyst is in your workspace, without a job here yet.')).toHaveAttribute('role', 'status');

  fireEvent.click(screen.getByRole('button', { name: 'New agent' }));
  expect(screen.getByLabelText('Name')).toHaveValue('Pricing analyst');
  expect(screen.getByLabelText('What it does')).toHaveValue('Compare prices');
  fireEvent.click(submit());
  await waitFor(() => expect(onDone).toHaveBeenCalledExactlyOnceWith('w-9'));
  expect(calls.create).toHaveBeenCalledOnce();
});

const OTHER = { kind: 'workforce' as const, ref: 'w-1', name: 'Ada', role: null, area: null };
const picker = (sessionId: string) => render(<SessionAgentPicker sessionId={sessionId} options={[OTHER]} assigned={[]} canCreate onPick={onDone} />);
function makeIn(sessionId: string) {
  const view = picker(sessionId);
  fireEvent.click(screen.getByRole('button', { name: 'New agent' }));
  type();
  fireEvent.click(submit());
  return view;
}

it('regression: no other agent can be opened while a new one is being made', async () => {
  let refuse!: (reason: Error) => void;
  calls.create.mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
  makeIn('s-busy');
  const row = screen.getByRole('button', { name: /Ada/ });
  expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled();
  expect(row).toBeDisabled();
  fireEvent.click(row);
  expect(onDone).not.toHaveBeenCalled();
  refuse(new Error('offline'));
  await waitFor(() => expect(row).toBeEnabled());
});

it('regression: an agent still without its job when the picker closed is gone on with in that session, not made again', async () => {
  let refuse!: (reason: Error) => void;
  calls.assign.mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
  const view = makeIn('s-closed');
  await waitFor(() => expect(calls.assign).toHaveBeenCalledOnce());
  view.unmount();
  refuse(new Error('offline'));

  const elsewhere = picker('s-elsewhere');
  expect(screen.queryByText(/without a job here yet/)).toBeNull();
  elsewhere.unmount();

  picker('s-closed');
  expect(screen.getByText('Pricing analyst is in your workspace, without a job here yet.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'New agent' }));
  expect(screen.getByLabelText('Name')).toHaveValue('Pricing analyst');
  fireEvent.click(submit());
  await waitFor(() => expect(onDone).toHaveBeenCalledExactlyOnceWith('w-9'));
  expect(calls.create).toHaveBeenCalledOnce();
});

it('says why an agent was not made, and keeps what was typed', async () => {
  calls.create.mockRejectedValue(new Error('No seats left'));
  fill();
  fireEvent.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('The agent was not created: No seats left');
  expect(screen.getByLabelText('What it does')).toHaveValue('Compare prices');
  expect(calls.assign).not.toHaveBeenCalled();
});
