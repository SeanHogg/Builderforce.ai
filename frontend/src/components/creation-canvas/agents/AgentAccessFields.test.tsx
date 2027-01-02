import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SessionAgentAccess } from '@/lib/sessionAgentsApi';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
// The themed popup is `Select`'s own matter: a native one stands in for it.
vi.mock('@/components/Select', () => ({ Select: (props: React.ComponentProps<'select'>) => <select {...props} /> }));

import { AgentAccessFields } from './AgentAccessFields';

const BUDGET = { id: 'AAAA', name: 'The budget' };
const PLAN = { id: 'bbbb', name: 'The plan' };
let latest: SessionAgentAccess;

function show(start: Partial<SessionAgentAccess> = {}) {
  function Host() {
    const [access, setAccess] = useState<SessionAgentAccess>({ objects: {}, default: 'ask', askFirst: [], ...start });
    latest = access;
    return <AgentAccessFields access={access} objects={[BUDGET, PLAN]} onChange={setAccess} />;
  }
  render(<Host />);
}
const choose = (name: string, value: string) => fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
const ask = () => screen.getByRole('switch', { name: 'Ask me before it changes anything' });

afterEach(cleanup);

it('regression: every object of the session is in one list, each to change, read or not see', () => {
  show();
  expect(screen.getAllByRole('combobox').map((box) => box.getAttribute('aria-label'))).toEqual(['Access to every object', 'Access to The budget', 'Access to The plan']);
  expect([...screen.getByRole('combobox', { name: 'Access to The plan' }).querySelectorAll('option')].map((option) => option.textContent)).toEqual(['Can change', 'Can read', 'No access']);
  choose('Access to The budget', 'none');
  expect(latest.objects).toEqual({ aaaa: 'none' });
});

it('a rule for an object that is not on the board stays in the list', () => {
  show({ objects: { cccc: 'none' } });
  expect(screen.getByRole('combobox', { name: 'Access to An object no longer in the session' })).toHaveValue('none');
});

it('regression: one switch asks before any change; off, single actions can still be asked about', () => {
  show();
  expect(ask()).toBeChecked();
  expect(screen.getByLabelText('Delete an object')).toBeDisabled();
  fireEvent.click(ask());
  expect(latest.default).toBe('edit');
  fireEvent.click(screen.getByLabelText('Delete an object'));
  expect(latest.askFirst).toEqual(['canvas.objects.delete']);
  fireEvent.click(ask());
  expect(latest).toMatchObject({ default: 'ask', askFirst: ['canvas.objects.delete'] });
});

it('an agent that can change nothing has nothing to ask about', () => {
  show({ default: 'read' });
  expect(ask()).toBeDisabled();
});
