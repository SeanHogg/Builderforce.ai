import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TestTopChrome } from '../testing/topChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * The prompt's placement control (float / dock / close) is in the prompt and in the Brain's own header while the World is on
 * screen; the design's header has no such control. A surface drawn on its own keeps it in its stage toolbar.
 */
const CONTROL = <button type="button" data-testid="prompt-control-probe">placement</button>;

describe('CanvasTopChrome — the prompt placement control', () => {
  it('regression: the World\'s header does not carry it', () => {
    render(<TestTopChrome worldTools promptControl={CONTROL} />);
    expect(screen.queryByTestId('prompt-control-probe')).toBeNull();
  });

  it('regression: a surface drawn on its own keeps the control in its stage toolbar, drawn once', () => {
    render(<TestTopChrome surface="page" promptControl={CONTROL} />);
    expect(screen.getAllByTestId('prompt-control-probe')).toHaveLength(1);
    expect(screen.getByTestId('stage-toolbar')).toContainElement(screen.getByTestId('prompt-control-probe'));
  });
});
