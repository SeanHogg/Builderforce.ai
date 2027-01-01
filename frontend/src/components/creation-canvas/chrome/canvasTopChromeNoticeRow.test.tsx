import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { baseDeclarations } from '../../../../../packages/knowledge-graph-view/src/testCss';
import { TestTopChrome } from '../testing/topChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * The World's header is ONE row, and a long notice (a held conflict's sentence) never adds a second or pushes the World down: it
 * is a chip under the header, over the stage, its whole text the tooltip. The app's problems stand beside it.
 */
const NOTICE = '1 edit conflicts with a change from another tab or device. Review it in the Brain chat.';
const here = dirname(fileURLToPath(import.meta.url));
const SESSION = readFileSync(join(here, '../styles/sessionHeader.module.css'), 'utf8');
const HEADER = readFileSync(join(here, '../../../../../packages/knowledge-graph-view/src/viewSpec/worldHeader.css'), 'utf8');

describe('CanvasTopChrome — what just happened stands under the one row', () => {
  it('regression: the notice and the health chip are under the header row, each once, and never in it', () => {
    render(<TestTopChrome worldTools notice={NOTICE} health={<span data-testid="test-health">2 problems</span>} />);
    const row = screen.getByTestId('agent-world-header');
    const region = within(screen.getByTestId('canvas-header'));
    const pill = region.getByTestId('canvas-session-pill');
    expect(region.getByTestId('test-health')).toBeInTheDocument();
    expect(row).not.toContainElement(pill);
    expect(within(row).queryByTestId('test-health')).toBeNull();
    // A compact chip: the whole sentence is its tooltip and its announced text.
    expect(pill).toHaveAttribute('title', NOTICE);
    expect(pill).toHaveAttribute('role', 'status');
    expect(pill).toHaveTextContent(NOTICE);
    expect(screen.getAllByTestId('canvas-session-pill')).toHaveLength(1);
  });

  it('regression: the header row never wraps, and the chip is out of flow and cut to the room it has', () => {
    const row = baseDeclarations(HEADER, '.aw-header');
    expect(row).toContain('height:var(--aw-header-height,52px)');
    expect(row).not.toContain('flex-wrap');
    const notes = baseDeclarations(SESSION, '.notes');
    expect(notes).toContain('position:absolute');
    expect(notes).toMatch(/max-width:min\(420px, ?calc\(100% - 96px/);
    expect(baseDeclarations(SESSION, '.region')).toContain('position:absolute');
  });
});
