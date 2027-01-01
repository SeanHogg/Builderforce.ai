import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { TestTopChrome } from '../testing/topChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/** ONE header on the web Canvas: while the World is on screen, its location and what needs you are drawn into this mount. */
describe('CanvasTopChrome — the World\'s mount', () => {
  it('regression: the header holds the World\'s mount while the World is on screen, once, and lays its parts out itself', () => {
    render(<TestTopChrome worldTools />);
    const mount = within(screen.getByTestId('agent-world-header')).getByTestId('canvas-world-tools');
    expect(screen.getAllByTestId('canvas-world-tools')).toHaveLength(1);
    expect(mount).toHaveStyle({ display: 'contents' });
    // The World draws where you are: this header has no location of its own beside it.
    expect(screen.queryByTestId('agent-world-location')).toBeNull();
  });

  it('regression: off the World there is no mount, so nothing is portalled into the header, which says where you are itself', () => {
    render(<TestTopChrome surface="page" title="Session" />);
    expect(screen.queryByTestId('canvas-world-tools')).toBeNull();
    expect(within(screen.getByTestId('agent-world-header')).getByTestId('agent-world-location')).toHaveTextContent(/^WorldSession$/);
    expect(screen.getByTestId('agent-world-location').querySelectorAll('.aw-header__sep svg')).toHaveLength(2);
  });
});
