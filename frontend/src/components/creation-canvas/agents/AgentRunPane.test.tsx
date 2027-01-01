import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ApiTransportError } from '@/lib/errors/transportFailure';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/de.json')).default as Record<string, unknown>,
));
vi.mock('@/components/creation-sessions/SessionScheduleSettings', () => ({ SessionScheduleSettings: () => null }));

import { AgentRunPane } from './AgentRunPane';

it('regression: a start that failed on the network says so in the reader\'s language, not in the error\'s own English', () => {
  const error = new ApiTransportError('offline', '/x', 'POST');
  render(<AgentRunPane sessionId="s1" name="Content" app="running" start={{ phase: null, failure: { code: null, error } }} canSchedule={false} />);
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('Ihr Gerät ist offline');
  expect(alert).not.toHaveTextContent(error.message);
});
