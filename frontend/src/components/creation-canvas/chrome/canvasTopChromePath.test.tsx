import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { renderWithPhase } from '../phase/testPhaseProvider';
import { TestTopChrome } from '../testing/topChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('next/navigation', () => ({ usePathname: () => '/create/abc', useSearchParams: () => new URLSearchParams(''), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: vi.fn() }) }));

const PICKER = <button type="button">Workspace picker</button>;
const paths = () => screen.queryAllByTestId('canvas-phase-path');

it('puts the workspace picker in the project menu, the header\'s first part, once', () => {
  renderWithPhase(<TestTopChrome worldTools title="Session" workspaceSwitcher={PICKER} />, { phase: 'idea', signals: {} });
  const header = within(screen.getByTestId('agent-world-header'));
  expect(screen.queryByRole('button', { name: 'Workspace picker' })).toBeNull();
  fireEvent.click(within(header.getByTestId('project-menu')).getByRole('button'));
  expect(within(screen.getByRole('dialog', { name: 'Switch app (current: All projects)' })).getByRole('button', { name: 'Workspace picker' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Workspace picker' })).toHaveLength(1);
});

it('puts a single workspace picker in the header of a page with no session menu', () => {
  renderWithPhase(<TestTopChrome worldTools sessionId={null} workspaceSwitcher={PICKER} />, { phase: 'idea', signals: {} });
  const picker = screen.getByRole('button', { name: 'Workspace picker' });
  expect(picker.closest('[data-header-part="project"]')).not.toBeNull();
  expect(screen.queryByTestId('project-menu')).toBeNull();
});

/** WHERE THE PATH CARD STANDS (PRD 32 · W7): with the phase in the session's details, and in the Room's own scene. Never in the header. */
describe('CanvasTopChrome — the path card', () => {
  it.each<CanvasSurfaceId>(['ideas', 'room', 'page'])('regression: the header carries neither the card nor a badge for it (%s)', (surface) => {
    renderWithPhase(<TestTopChrome worldTools={surface !== 'page'} surface={surface} />, { phase: 'measure', signals: {} });
    expect(screen.queryByRole('button', { name: /away/ })).toBeNull();
    expect(paths()).toHaveLength(0);
  });
});
