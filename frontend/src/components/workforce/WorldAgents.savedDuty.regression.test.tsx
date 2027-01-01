/** In a session what an agent does is saved, so the app's own workforce controls offer no box that saves nothing. */
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const launched = vi.hoisted(() => ({
  org: { name: 'team', budget: {}, departments: [], agents: [{ id: 'research' }] },
  workforce: {
    events: { history: () => [{ type: 'workforce.started', name: 'team', autonomy: 'supervised', agents: ['research'], seq: 1, ts: 1 }], subscribe: () => () => undefined },
    approvals: () => [], resolveApproval: () => true, kickoff: () => ({ ok: true, assignmentId: 'a1' }), assign: () => ({ ok: true, assignmentId: 'a2' }),
  },
}));
vi.mock('@/lib/workforce/roomWorkforce', () => ({ roomWorkforceFor: () => launched, roomLaunchRun: () => undefined }));
vi.mock('@/lib/workforce/tabWorkforces', () => ({ workforceFor: () => launched, subscribeWorkforces: () => () => undefined }));
vi.mock('./WorkforceLaunch', () => ({ WorkforceLaunch: () => null }));
vi.mock('./WorkforceEvents', () => ({ WorkforceEvents: () => null }));

import { useWorldWorkforce } from './useWorldWorkforce';

function Controls({ sessionId }: { sessionId?: string }) {
  return useWorldWorkforce('7', sessionId, 'research').controls;
}

it('regression: a session has no form that merges what an agent does into an unsaved task', () => {
  const { container } = render(<Controls sessionId="s1" />);
  expect(screen.getByRole('button', { name: 'Start the workforce' })).toBeInTheDocument();
  expect(container.querySelector('.bfw-brief')).toBeNull();
  expect(container.querySelector('.bfw-assign')).toBeNull();
});

it('outside a session, where nothing is assigned, a single task can still be given', () => {
  const { container } = render(<Controls />);
  expect(container.querySelector('.bfw-brief')).toBeNull();
  expect(container.querySelector('.bfw-assign')).not.toBeNull();
});
