import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { CanvasSurfaceProvider } from '../canvasSurfaceContext';
import { renderWithPhase } from '../phase/testPhaseProvider';
import { CanvasTopChrome } from './CanvasTopChrome';
import { WorldHeaderToolsProvider } from './worldHeaderTools';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * The Board opens in the World's object panel, so the World's ONE header row is the only chrome on screen while a person works
 * on the board. The prompt's placement control (float / dock / close) used to live only in the flat board's stage toolbar; with
 * no flat board it vanished, and a prompt docked into the Brain column (no header of its own) could no longer be closed.
 */
function chrome(worldTools: boolean) {
  return (
    <WorldHeaderToolsProvider>
      <CanvasSurfaceProvider value="graph">
        <CanvasTopChrome
          worldTools={worldTools}
          phoneViewport={false}
          topChromeRef={() => {}}
          title="Untitled session"
          setSurface={vi.fn()}
          collapsed={false}
          roster={[]}
          share={{ available: false } as never}
          inviteMenu={null}
          boardMenu={null}
          notice=""
          promptControl={<button type="button" data-testid="prompt-control-probe">placement</button>}
        />
      </CanvasSurfaceProvider>
    </WorldHeaderToolsProvider>
  );
}

describe('CanvasTopChrome — the prompt placement control while the World is on screen', () => {
  it('regression: the World\'s header row carries the prompt placement control (the Board is in the World\'s panel)', () => {
    renderWithPhase(chrome(true), { phase: 'idea', signals: {} });
    expect(screen.getAllByTestId('prompt-control-probe')).toHaveLength(1);
    expect(screen.getByTestId('studio-header-row')).toContainElement(screen.getByTestId('prompt-control-probe'));
  });

  it('regression: a surface drawn on its own keeps the control in its stage toolbar, drawn once', () => {
    renderWithPhase(chrome(false), { phase: 'idea', signals: {} });
    expect(screen.getAllByTestId('prompt-control-probe')).toHaveLength(1);
  });
});
