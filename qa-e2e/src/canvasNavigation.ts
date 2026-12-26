import type { Page } from '@playwright/test';

/** Optional invitations must be dismissed through the product's own controls. */
export async function prepareCanvasPage(page: Page) {
  const consent = page.getByRole('button', { name: 'Necessary only', exact: true });
  await page.addLocatorHandler(consent, () => consent.click());
  const invitation = page.locator('[data-guest-wall-overlay="shell"]');
  await page.addLocatorHandler(invitation, () => invitation.getByRole('button', { name: 'Close', exact: true }).click());
  // The World's first-visit introduction is a modal over everything in the World, the outline included. Pressed by keyboard: an open menu may be over it.
  const introduction = page.getByTestId('agent-world-coach');
  await page.addLocatorHandler(introduction, () => introduction.getByRole('button', { name: 'Skip', exact: true }).press('Enter'));
}

/** Compact World search opens the same object panel as its 3D place. */
export async function openPlace(page: Page, name: string) {
  const close = page.getByTestId('agent-world-object-close');
  if (await close.isVisible()) await close.click();
  const tools = page.getByTestId('agent-world-header-tools').or(page.getByTestId('agent-world-surface')).first();
  const search = tools.getByRole('searchbox');
  if (!(await search.isVisible())) await tools.getByRole('button', { name: 'Search', exact: true }).click();
  await search.fill(name);
  await tools.locator('.aw-search-results').getByRole('button', { name, exact: true }).last().click();
}
