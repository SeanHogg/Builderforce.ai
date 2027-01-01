// @vitest-environment jsdom
/** The open site's readings reach the World's object panel with their icons, so an unselected one can be an icon only. */
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CanvasSurfaceActionsProvider, useCanvasSurfaceActions, type CanvasSurfaceContribution } from '../canvasSurfaceActions';
import { useObjectPanelTabs } from './useObjectPanelTabs';

const contribution: CanvasSurfaceContribution = { readings: { available: ['preview', 'code', 'database'], active: 'preview' } };
const setSurface = vi.fn();

function Site() {
  useCanvasSurfaceActions(() => contribution, [], true);
  return null;
}

function Tabs() {
  const readings = useObjectPanelTabs(setSurface);
  return <output>{readings?.tabs.map((tab) => `${tab.id}:${tab.icon}`).join(' ')}</output>;
}

it('regression: each reading carries the icon the workspace views give it', async () => {
  render(<CanvasSurfaceActionsProvider><Site /><Tabs /></CanvasSurfaceActionsProvider>);
  expect(await screen.findByText('preview:eye code:code data:database')).toBeInTheDocument();
});
