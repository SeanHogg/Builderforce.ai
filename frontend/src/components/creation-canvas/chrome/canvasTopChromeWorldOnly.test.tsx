import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CanvasSurfaceProvider } from '../canvasSurfaceContext';
import { renderWithPhase } from '../phase/testPhaseProvider';
import { CanvasTopChrome } from './CanvasTopChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * THERE IS ONLY THE WORLD. The chrome draws no strip of surfaces (World · Board · Preview · Code · Data · Runs · Insights ·
 * Chat · Ideas · Knowledge): each is an object in the World, opened in its ONE object panel by clicking it.
 */
function chrome(surface: CanvasSurfaceId, worldTools: boolean, phoneViewport: boolean, setSurface = vi.fn()) {
  renderWithPhase(
    <CanvasSurfaceProvider value={surface}>
      <CanvasTopChrome
        worldTools={worldTools}
        phoneViewport={phoneViewport}
        topChromeRef={() => {}}
        title="Session"
        setSurface={setSurface}
        collapsed={false}
        roster={[]}
        share={{ available: false } as never}
        inviteMenu={null}
        boardMenu={null}
        notice=""
      />
    </CanvasSurfaceProvider>,
    { phase: 'idea', signals: {} },
  );
  return setSurface;
}

function expectNoSurfaceSwitcher() {
  expect(screen.queryByTestId('canvas-surface-strip')).toBeNull();
  expect(screen.queryByTestId('workspace-view-bar')).toBeNull();
  expect(screen.queryByRole('tablist', { name: 'Workspace view' })).toBeNull();
  expect(screen.queryByRole('group', { name: 'Canvas view' })).toBeNull();
  for (const name of ['World', 'Board', 'Preview', 'Code', 'Data', 'Runs', 'Insights']) expect(screen.queryByRole('tab', { name })).toBeNull();
  for (const name of ['Chat', 'Ideas', 'Knowledge']) expect(screen.queryByRole('button', { name })).toBeNull();
}

describe('regression: no surface switcher strip on the World Canvas', () => {
  it.each([false, true])('regression: the World draws no surface strip (phone: %s)', (phone) => {
    chrome('room', true, phone);
    expectNoSurfaceSwitcher();
  });

  it.each([false, true])('regression: a surface drawn on its own has no surface strip, only the way back to the World (phone: %s)', (phone) => {
    const setSurface = chrome('page', false, phone);
    expectNoSurfaceSwitcher();
    fireEvent.click(screen.getByTestId('surface-tools-world'));
    expect(setSurface).toHaveBeenCalledWith('room');
    expect(screen.getByTestId('surface-tools-world')).toHaveAccessibleName('Back to the world');
  });

  it('regression: the phone stage sheet offers the phases only, with no surface row', () => {
    chrome('room', true, true);
    fireEvent.click(screen.getByTestId('canvas-app-bar-stage'));
    expect(screen.getByTestId('canvas-stage-sheet')).toBeInTheDocument();
    expectNoSurfaceSwitcher();
  });
});
