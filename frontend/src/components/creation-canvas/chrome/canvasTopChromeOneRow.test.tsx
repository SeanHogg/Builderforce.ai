import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { TestTopChrome } from '../testing/topChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * ONE header row while the World is on screen (the design's). What a person does with the board stands in the World, so the
 * commands are not drawn here at all; a surface drawn on its own keeps them in its row under the header.
 */
const COMMANDS = <button type="button" data-testid="test-commands">undo</button>;

describe('CanvasTopChrome — one header row on the World', () => {
  it('regression: on the World there is one row, with no toolbar row and no commands', () => {
    render(<TestTopChrome worldTools commands={COMMANDS} />);
    const header = screen.getByTestId('canvas-header');
    expect(within(header).getAllByTestId('agent-world-header')).toHaveLength(1);
    expect(screen.queryByTestId('canvas-surface-row')).toBeNull();
    expect(screen.queryByTestId('stage-toolbar')).toBeNull();
    expect(screen.queryByTestId('test-commands')).toBeNull();
    expect(within(header).getByTestId('canvas-world-tools')).toBeInTheDocument();
  });

  it('regression: off the World the commands keep their row under the header', () => {
    render(<TestTopChrome surface="page" commands={COMMANDS} />);
    const tools = screen.getByTestId('canvas-surface-row');
    expect(within(tools).getByTestId('test-commands')).toBeInTheDocument();
    expect(screen.getAllByTestId('test-commands')).toHaveLength(1);
    expect(within(screen.getByTestId('agent-world-header')).queryByTestId('test-commands')).toBeNull();
  });
});
