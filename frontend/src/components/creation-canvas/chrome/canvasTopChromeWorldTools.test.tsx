import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { CanvasSurfaceProvider } from '../canvasSurfaceContext';
import { renderWithPhase } from '../phase/testPhaseProvider';
import { CanvasTopChrome } from './CanvasTopChrome';
import { WorldHeaderToolsProvider } from './worldHeaderTools';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/** ONE header on the web Canvas: while the World is on screen, the top bar carries the World's tools (Views, Search, More). */
function chrome(worldTools: boolean, phoneViewport = false) {
  return (
    <WorldHeaderToolsProvider>
      <CanvasSurfaceProvider value="knowledge">
        <CanvasTopChrome
          worldTools={worldTools}
          phoneViewport={phoneViewport}
          topChromeRef={() => {}}
          title="Session"
          surface="knowledge"
          setSurface={vi.fn()}
          collapsed={false}
          roster={[]}
          share={{ available: false } as never}
          inviteMenu={null}
          boardMenu={null}
          notice=""
        />
      </CanvasSurfaceProvider>
    </WorldHeaderToolsProvider>
  );
}

describe('CanvasTopChrome — the World tools mount', () => {
  it('regression: the desktop top bar holds the World tools mount while the World is on screen', () => {
    renderWithPhase(chrome(true), { phase: 'idea', signals: {} });
    expect(within(screen.getByTestId('studio-header')).getByTestId('canvas-world-tools')).toBeInTheDocument();
  });

  it('regression: the phone app bar holds it on a phone, so More stays reachable at 360px', () => {
    renderWithPhase(chrome(true, true), { phase: 'idea', signals: {} });
    expect(within(screen.getByTestId('canvas-app-bar')).getByTestId('canvas-world-tools')).toBeInTheDocument();
    expect(screen.getAllByTestId('canvas-world-tools')).toHaveLength(1);
  });

  it('regression: off the World there is no mount, so nothing is portalled into the bar', () => {
    renderWithPhase(chrome(false), { phase: 'idea', signals: {} });
    expect(screen.queryByTestId('canvas-world-tools')).toBeNull();
  });
});
