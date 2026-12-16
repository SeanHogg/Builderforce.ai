import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { CanvasSurfaceProvider } from '../canvasSurfaceContext';
import { renderWithPhase } from '../phase/testPhaseProvider';
import { CanvasTopChrome } from './CanvasTopChrome';
import { WorldHeaderToolsProvider } from './worldHeaderTools';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * ONE header row while the World is on screen (the mockup's): the commands (people, undo / redo, views, full screen) join
 * the header's actions beside the World's tools, instead of a second toolbar row under it.
 */
function chrome(worldTools: boolean) {
  return (
    <WorldHeaderToolsProvider>
      <CanvasSurfaceProvider value="knowledge">
        <CanvasTopChrome
          worldTools={worldTools}
          phoneViewport={false}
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
          secondaryActions={<button type="button" data-testid="test-secondary">people</button>}
          commands={<button type="button" data-testid="test-commands">undo</button>}
        />
      </CanvasSurfaceProvider>
    </WorldHeaderToolsProvider>
  );
}

describe('CanvasTopChrome — one header row on the World', () => {
  it('regression: on the World the commands sit in the header row, with no second toolbar row', () => {
    renderWithPhase(chrome(true), { phase: 'idea', signals: {} });
    const header = screen.getByTestId('studio-header');
    expect(screen.queryByTestId('studio-header-tools')).toBeNull();
    expect(within(header).getByTestId('test-secondary')).toBeInTheDocument();
    expect(within(header).getByTestId('test-commands')).toBeInTheDocument();
    // Beside the World's own tools, once each.
    expect(screen.getAllByTestId('test-commands')).toHaveLength(1);
    expect(within(header).getByTestId('canvas-world-tools')).toBeInTheDocument();
  });

  it('regression: off the World the commands keep their toolbar row under the header', () => {
    renderWithPhase(chrome(false), { phase: 'idea', signals: {} });
    const tools = screen.getByTestId('studio-header-tools');
    expect(within(tools).getByTestId('test-secondary')).toBeInTheDocument();
    expect(within(tools).getByTestId('test-commands')).toBeInTheDocument();
    expect(screen.getAllByTestId('test-commands')).toHaveLength(1);
  });
});
