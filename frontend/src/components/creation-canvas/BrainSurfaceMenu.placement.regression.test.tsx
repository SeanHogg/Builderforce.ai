// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { BrainSurfaceMenu } from './BrainSurfaceMenu';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('./canvasDiagnosticsContext', () => ({ useCanvasDiagnosticsReport: () => null }));

const NAMES = ['Dock the prompt in Brain', 'Float the prompt over the World', 'Close the prompt'];
it('regression: the conversation and composer move together using only the side controls', () => {
  const onSideChange = vi.fn();
  render(<BrainSurfaceMenu side="right" size="slim" onSideChange={onSideChange} onSizeChange={vi.fn()}
    showExecutionSteps onShowExecutionStepsChange={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'More Brain options' }));
  for (const name of NAMES) expect(screen.queryByRole('menuitemcheckbox', { name })).toBeNull();
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Dock Brain to the left' }));
  expect(onSideChange).toHaveBeenCalledWith('left');
});
