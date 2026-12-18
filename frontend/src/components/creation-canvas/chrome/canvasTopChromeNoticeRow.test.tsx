import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { CanvasSurfaceProvider } from '../canvasSurfaceContext';
import { renderWithPhase } from '../phase/testPhaseProvider';
import { CanvasTopChrome } from './CanvasTopChrome';
import { WorldHeaderToolsProvider } from './worldHeaderTools';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * The World's header is ONE row with the session's last notice IN it: a long notice (a held conflict's sentence) used to
 * take a row of its own, and the commands a third. The notice is a compact chip in the same row, its whole text the tooltip.
 */
const NOTICE = '1 edit conflicts with a change from another tab or device. Review it in the Brain chat.';

function chrome(worldTools: boolean) {
  return (
    <WorldHeaderToolsProvider>
      <CanvasSurfaceProvider value="knowledge">
        <CanvasTopChrome
          worldTools={worldTools}
          phoneViewport={false}
          topChromeRef={() => {}}
          title="Session"
          setSurface={vi.fn()}
          collapsed={false}
          roster={[]}
          share={{ available: false } as never}
          inviteMenu={null}
          boardMenu={null}
          notice={NOTICE}
          health={<span data-testid="test-health">No problems</span>}
          commands={<button type="button" data-testid="test-commands">undo</button>}
        />
      </CanvasSurfaceProvider>
    </WorldHeaderToolsProvider>
  );
}

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../styles/studioHeader.module.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The body of the `@container (min-width:1100px)` block (the one with no upper bound). */
function wideBlock(): string {
  const start = css.indexOf('@container (min-width:1100px) {');
  if (start < 0) throw new Error('no wide-stage container block');
  let depth = 0;
  for (let index = css.indexOf('{', start); index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    if (css[index] === '}') depth -= 1;
    if (depth === 0) return css.slice(start, index + 1);
  }
  throw new Error('unclosed container block');
}

describe('CanvasTopChrome — the notice shares the World\'s one header row', () => {
  it('regression: on the World the notice, the health chip, the commands and the World tools are ONE row', () => {
    renderWithPhase(chrome(true), { phase: 'idea', signals: {} });
    const row = screen.getByTestId('studio-header-row');
    expect(row).toHaveAttribute('data-rows', 'one');
    expect(screen.queryByTestId('studio-header-tools')).toBeNull();
    const pill = within(row).getByTestId('canvas-session-pill');
    expect(within(row).getByTestId('test-health')).toBeInTheDocument();
    expect(within(row).getByTestId('test-commands')).toBeInTheDocument();
    expect(within(row).getByTestId('canvas-world-tools')).toBeInTheDocument();
    // A compact chip: the whole sentence is its tooltip and its announced text, never a row of its own.
    expect(pill).toHaveAttribute('title', NOTICE);
    expect(pill).toHaveTextContent(NOTICE);
    expect(screen.getAllByTestId('canvas-session-pill')).toHaveLength(1);
  });

  it('regression: off the World the header keeps its toolbar row (two rows)', () => {
    renderWithPhase(chrome(false), { phase: 'idea', signals: {} });
    expect(screen.getByTestId('studio-header-row')).toHaveAttribute('data-rows', 'two');
    expect(screen.getByTestId('studio-header-tools')).toBeInTheDocument();
  });

  it('regression: on a desktop-wide stage the one-row header and its actions never wrap, and the notice gives way', () => {
    const wide = wideBlock();
    expect(wide).toMatch(/\.header\[data-rows='one'\],\s*\.header\[data-rows='one'\] > \.actions,\s*\.header\[data-rows='one'\] > \.actions > \*\s*\{\s*flex-wrap:nowrap;/);
    expect(wide).toMatch(/\.header\[data-rows='one'\] > \.status\s*\{[^}]*max-width:/);
    // Narrower than that it wraps (the base rule), so nothing overflows.
    expect(css).toMatch(/\.header, \.toolbar \{[^}]*flex-wrap:wrap;/);
  });
});
