// @vitest-environment jsdom
/** regression: over the World a docked prompt could be floated but not closed. Brain's menu has every placement. */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { BrainSurfaceMenu } from './BrainSurfaceMenu';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('./canvasDiagnosticsContext', () => ({ useCanvasDiagnosticsReport: () => null }));

const NAMES = ['Dock the prompt in Brain', 'Float the prompt over the World', 'Close the prompt'];
const open = (promptPlacement?: { value: 'docked' | 'float' | 'closed'; onChange: (next: string) => void }) => {
  render(<BrainSurfaceMenu showExecutionSteps onShowExecutionStepsChange={vi.fn()} {...(promptPlacement && { promptPlacement })} />);
  fireEvent.click(screen.getByRole('button', { name: 'More Brain options' }));
};

it('regression: docks, floats and closes the prompt, and says which it is', () => {
  const onChange = vi.fn();
  open({ value: 'docked', onChange });
  expect(NAMES.map((name) => screen.getByRole('menuitemcheckbox', { name }).getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Close the prompt' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith('closed');
  expect(screen.queryByRole('menu')).toBeNull();
});

it('regression: a prompt the person cannot move has none of them', () => {
  open();
  for (const name of NAMES) expect(screen.queryByRole('menuitemcheckbox', { name })).toBeNull();
});
