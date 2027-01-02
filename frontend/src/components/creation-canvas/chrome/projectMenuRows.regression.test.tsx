// @vitest-environment jsdom
/** regression: the project menu calls its list what it is, sessions, and every row in it has the one look, "Make this a project" too. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { baseDeclarations } from '../../../../../packages/knowledge-graph-view/src/testCss';
import { ProjectSwitcher } from './ProjectSwitcher';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [{ id: 's1', title: 'Shop' }, { id: 's2', title: 'Blog' }], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: vi.fn() }) }));
vi.mock('@/lib/embeddedApps', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/embeddedApps')>()),
  embeddedAppsApi: { sessionAppState: () => Promise.resolve({ app: null, role: 'owner', title: 'Shop' }) },
}));

it('regression: the list is the recent sessions, and every row is an icon and words in a box of rows', async () => {
  render(<ProjectSwitcher currentId="s1" showProjectActions onShare={vi.fn()} onExitToLibrary={vi.fn()} />);
  fireEvent.click(screen.getByRole('button'));
  const menu = screen.getByRole('dialog');
  const convert = await within(menu).findByRole('button', { name: 'Make this a project' });
  const sessions = within(menu).getByRole('group', { name: 'Recent sessions' });
  expect(within(sessions).getAllByRole('link').map((row) => row.textContent)).toEqual(['Shop', 'Blog']);
  expect(within(sessions).getByRole('link', { name: 'Shop' })).toHaveAttribute('aria-current', 'page');

  const rows = [...within(menu).getAllByRole('link'), ...within(menu).getAllByRole('button')];
  expect(rows).toContain(convert);
  expect(within(menu).getByRole('button', { name: 'New session' })).toBeInTheDocument();
  for (const row of rows) {
    expect(row.parentElement!.className).toContain('menuRows');
    expect(row.querySelector('span[aria-hidden] > svg')).not.toBeNull();
    expect(row.querySelector('bdi')).not.toBeNull();
  }
});

it('regression: a long title is cut, and a long list scrolls in the menu', () => {
  const css = readFileSync(resolve(__dirname, '../styles/studioHeader.module.css'), 'utf8');
  expect(baseDeclarations(css, '.menuRows > :is(a, button) > bdi')).toContain('text-overflow:ellipsis');
  expect(baseDeclarations(css, '.menuRows[data-scrolls]')).toContain('overflow-y:auto');
});
