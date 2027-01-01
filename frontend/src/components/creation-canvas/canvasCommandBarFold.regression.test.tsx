import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CreationCanvas } from './CreationCanvas';

it('regression: folding the bar is an icon with a tooltip, and its text shows while the bar is folded', () => {
  render(<CreationCanvas sessionId="command-bar-fold" persistence="local" />);
  const fold = () => screen.getByTestId('canvas-bar-collapse');
  expect(fold()).toHaveAttribute('title', 'Collapse the toolbar');
  expect(fold()).not.toHaveAttribute('data-shown');
  fireEvent.click(fold());
  expect(fold()).toHaveAttribute('data-shown', 'true');
  expect(fold()).toHaveTextContent('Show the toolbar');
});
