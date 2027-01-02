import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TestTopChrome } from '../testing/topChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

describe('CanvasTopChrome', () => {
  it.each([true, false])('regression: no independent prompt placement controls (World %s)', (worldTools) => {
    render(<TestTopChrome surface="page" worldTools={worldTools} />);
    expect(screen.queryByTestId(/canvas-prompt-placement-/)).toBeNull();
    if (!worldTools) expect(screen.getByTestId('stage-toolbar')).toBeInTheDocument();
  });
});
