// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { IconBar } from '@builderforce/design-system/react';
import { expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useSessionActionItems } from './useSessionActionItems';

function Row() {
  const items = useSessionActionItems();
  return <IconBar mode="actions" label="Session" value={null} items={items(['outcomes', 'talktrack', 'run'])} />;
}

it('regression: an action that opens a panel says whether it is open, never that it is pressed, and a command says neither', () => {
  const run = vi.fn();
  render(<CanvasTestValues actions={{ handlers: { outcomes: { run, active: true }, talktrack: { run, active: false }, run: { run } } } as never}><Row /></CanvasTestValues>);
  const said = (name: string) => { const button = screen.getByRole('button', { name }); return [button.getAttribute('aria-expanded'), button.getAttribute('aria-pressed')]; };
  expect(said('View outcome metrics')).toEqual(['true', null]);
  expect(said('Record walkthrough')).toEqual(['false', null]);
  expect(said('Run workflow')).toEqual([null, null]);
});
