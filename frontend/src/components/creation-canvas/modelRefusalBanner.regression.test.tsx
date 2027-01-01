import 'fake-indexeddb/auto';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { writeSectionTourHistory } from '@/lib/onboarding/browserSectionTourHistory';
import { createLocalCreationSession } from '@/lib/pendingWork';
import { canvasTurnRunner, chooseWhereModelsRun } from '@/test/canvasTurnRunnerMock';
import { CREATION_CANVAS_TOUR, CreationCanvas } from './CreationCanvas';

/**
 * The whole way of a refused opening prompt: it is sent once, its refusal stands as the banner beside the conversation, and the remedy
 * sends it again. Looked for by the button's text: a role query reads the style of every element of the canvas each time it looks.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => vi.fn(async () => true) }));
vi.mock('@/lib/creationCanvasAi', async (importOriginal) => (await import('@/test/canvasTurnRunnerMock')).canvasTurnRunnerModule(
  await importOriginal<typeof import('@/lib/creationCanvasAi')>(),
));
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ ready: true, hasTenant: false, tenantId: null }) }));
const toasts = vi.hoisted(() => ({ show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => toasts }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

const buttons = (name: string) => [...document.querySelectorAll('button')].filter((button) => button.textContent?.trim() === name || button.getAttribute('aria-label') === name);

it('regression: a refused opening prompt ran once and offers its remedies, and Switch to Hybrid sends it again', async () => {
  localStorage.clear();
  writeSectionTourHistory(CREATION_CANVAS_TOUR.sectionId, 'guest', { ...CREATION_CANVAS_TOUR, visits: 1, outcome: 'dismissed' });
  chooseWhereModelsRun();
  localStorage.setItem('bf_guest_token', 'guest-token');
  localStorage.setItem('bf_guest_token_exp', String(Date.now() + 3_600_000));
  canvasTurnRunner.mockReset();
  canvasTurnRunner.mockImplementationOnce(async () => { throw new Error('no_local_model'); });
  canvasTurnRunner.mockImplementation(async () => 'Dear Ava, I am so proud of you.');
  const sessionId = createLocalCreationSession('Help me write a letter to my daughter');

  render(<CreationCanvas initialSurface="room" sessionId={sessionId} persistence="local" />);

  await waitFor(() => expect(canvasTurnRunner).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(buttons('Switch to Hybrid').length).toBeGreaterThan(0));
  expect(buttons('Download a local model').length).toBeGreaterThan(0);
  expect(canvasTurnRunner).toHaveBeenCalledTimes(1);

  await act(async () => { fireEvent.click(buttons('Switch to Hybrid')[0]!); });

  await waitFor(() => expect(canvasTurnRunner).toHaveBeenCalledTimes(2));
  expect(canvasTurnRunner.mock.calls[1]![0]).toMatchObject({ prompt: 'Help me write a letter to my daughter' });
  await waitFor(() => expect(buttons('Switch to Hybrid')).toHaveLength(0));
}, 120_000);
