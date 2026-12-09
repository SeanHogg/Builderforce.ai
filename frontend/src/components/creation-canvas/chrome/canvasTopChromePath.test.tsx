import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CanvasSurfaceProvider } from '../canvasSurfaceContext';
import { renderWithPhase } from '../phase/testPhaseProvider';
import { CanvasTopChrome } from './CanvasTopChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * WHERE THE PATH CARD STANDS (PRD 32 · W7). The chrome carries it on every surface but
 * the Room, whose scene says the same thing as a sign station — a second copy floated
 * over the scene and covered its toolbar and its list.
 */
function chrome(surface: CanvasSurfaceId, phoneViewport = false, workspaceSwitcher?: ReactNode) {
  return (
    <CanvasSurfaceProvider value={surface}>
      <CanvasTopChrome
        phoneViewport={phoneViewport}
        topChromeRef={() => {}}
        title="Session"
        surface={surface}
        setSurface={vi.fn()}
        collapsed={false}
        roster={[]}
        share={{ available: false } as never}
        inviteMenu={null}
        boardMenu={null}
        notice=""
        workspaceSwitcher={workspaceSwitcher}
      />
    </CanvasSurfaceProvider>
  );
}

const paths = () => screen.queryAllByTestId('canvas-phase-path');

it('puts the workspace picker and the stage stepper in the same desktop header', () => {
  renderWithPhase(chrome('graph', false, <button type="button">Workspace picker</button>), { phase: 'idea', signals: {} });
  const header = within(screen.getByTestId('studio-header'));
  const breadcrumb = within(header.getByRole('navigation'));
  expect(breadcrumb.getByRole('button', { name: 'Workspace picker' })).toBeInTheDocument();
  expect(breadcrumb.getByText('Session')).toHaveAttribute('aria-current', 'page');
  const views = within(header.getByTestId('workspace-view-bar'));
  expect(views.getByRole('tab', { name: 'Board' })).toBeInTheDocument();
  expect(views.getByRole('button', { name: 'Ideas' })).toBeInTheDocument();
  expect(header.getByRole('tab', { name: /^Idea,/ })).toHaveAttribute('aria-selected', 'true');
});

it('puts a single workspace picker in the phone canvas chrome', () => {
  renderWithPhase(chrome('graph', true, <button type="button">Workspace picker</button>), { phase: 'idea', signals: {} });
  const picker = screen.getByRole('button', { name: 'Workspace picker' });
  expect(screen.getByTestId('canvas-app-bar').parentElement).toContainElement(picker);
  expect(screen.queryByTestId('studio-header')).toBeNull();
});

describe('CanvasTopChrome — the path card', () => {
  it('opens from the header badge on the board in an unready phase', () => {
    renderWithPhase(chrome('graph'), { phase: 'measure', signals: {} });
    expect(paths()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /away/ }));
    expect(paths()).toHaveLength(1);
  });

  it('stands down on the Room, where the scene carries it', () => {
    renderWithPhase(chrome('room'), { phase: 'measure', signals: {} });
    expect(screen.queryByRole('button', { name: /away/ })).toBeNull();
    expect(paths()).toHaveLength(0);
  });

  it('stands down on the Room on a phone too', () => {
    renderWithPhase(chrome('room', true), { phase: 'measure', signals: {} });
    expect(paths()).toHaveLength(0);
  });
});
