import { chooseLocalModels, closeProjectMenu, expectOpenSession, expectSessionNamed, openNewObject, openObjectPicker, openPlace, openProjectMenu, prepareCanvasPage, projectButton, renameAndSync } from '../src/canvasNavigation';
import { requireSyncRole } from '../src/canvasSyncChecks';
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test } from '../src/sessionFixture';

/**
 * Creation Canvas conformance.
 *
 * ── WHY THESE SELECT BY TEST ID ──────────────────────────────────────────────
 * This file used to select by accessible name — `/session title/i`, `/ask brain/i`,
 * `/send to brain/i`. Both consequences were silent: the suite could only ever pass
 * in English, in a product that ships five locales, and any copy edit turned it red
 * with no behaviour change. The canvas now carries stable `data-testid`s on the
 * board, the composer, the object picker and every node, so these assert BEHAVIOUR and
 * survive both a re-word and a locale switch.
 *
 * Where a test genuinely asserts COPY (the guest gate wording), it says so and uses
 * text on purpose.
 */

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance; skipped in customer-project mode');
test.beforeEach(async ({ page }) => prepareCanvasPage(page));
// The stage retains other boards, including their hidden header controls.
const activeBoard = (page: Page) => page.locator('.stage-split__stage > [data-active="true"]');
const WORKSPACE_PATH = /\/create\/[a-f0-9-]{36}$/i;
/** A visitor with no account. A context that does not say so inherits the config's signed-in `storageState`. */
const GUEST = { storageState: undefined };

test('anonymous homepage prompt opens an unrestricted local Creation Session', async ({ browser, baseURL }) => {
  // Two starts of the World: too long for the default 45 seconds under software rendering.
  test.setTimeout(120_000);
  const context = await browser.newContext({ baseURL, ...GUEST });
  const page = await context.newPage();
  await prepareCanvasPage(page);
  await page.goto('/');
  await page.getByRole('textbox', { name: /ai workforce|create|describe/i }).fill('Build a new website');
  await page.getByRole('button', { name: 'Start creating', exact: true }).click();
  await chooseLocalModels(page);
  await expect(page).toHaveURL(WORKSPACE_PATH);
  await expectOpenSession(page, 'Build a new website');
  await expect(page.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/assigned resources|required project/i)).toHaveCount(0);
  await expect(page.getByTestId('agent-world-surface')).toBeVisible();
  await page.reload();
  await expectOpenSession(page, 'Build a new website');
  await context.close();
});

test('signed-in user can create and reopen a durable Canvas Session', async ({ page }) => {
  // Three starts of the World, under software rendering.
  test.setTimeout(120_000);
  await page.goto('/create/new');
  await expect(page).toHaveURL(/\/create\/(?!local-)[a-f0-9-]+/);
  await expectOpenSession(page);
  const path = new URL(page.url()).pathname;
  await expect(page.getByTestId('agent-world-surface')).toBeVisible();
  await page.goto(path.replace('/create/', '/studio/'));
  expect(new URL(page.url()).pathname).toBe(path);
  await page.reload();
  await expectOpenSession(page);
  await expect(page.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
});

test('the QA objects are in the object picker and land in the World', async ({ page }) => {
  // The World starts, then an object is placed and opened in it, under software rendering.
  test.setTimeout(120_000);
  await page.goto('/create/new');
  await expectOpenSession(page);

  const picker = await openObjectPicker(page);

  // The picker's search matches on KIND as well as on the localized label, so
  // filtering here stays locale-independent.
  await picker.locator('input').fill('quality');
  for (const kind of ['testPlan', 'testCase', 'testRun', 'defect']) {
    await expect(page.getByTestId(`canvas-picker-${kind}`), `${kind} is offered`).toBeVisible();
  }

  await openNewObject(page, 'testPlan');
  await expect(page.getByTestId('canvas-node-testPlan')).toBeVisible();
});

/**
 * Phone chrome vs desktop chrome, in both themes.
 *
 * The homepage flow is the one that does not need a signed-in session. Theme is
 * `html[data-theme]` + `bf-theme` in localStorage — NOT prefers-color-scheme
 * (passing `colorScheme` alone would test dark twice).
 */
async function openLocalCanvas(page: import('@playwright/test').Page, prompt = 'Build a new website') {
  await page.goto('/');
  await page.getByRole('textbox', { name: /ai workforce|create|describe/i }).fill(prompt);
  await page.getByRole('button', { name: 'Start creating', exact: true }).click();
  await chooseLocalModels(page);
  await expect(page).toHaveURL(WORKSPACE_PATH);
  await expect(page.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
}

/**
 * The ONE header (`WorldHeader`), once and inside the page. A phone keeps the logo, the project, Search, New and Brain in sight; where
 * you are, saved, the people and Share are in the menu the project's name opens, and there is no ••• beside it.
 */
async function expectHeader(page: import('@playwright/test').Page, width: 'phone' | 'desktop', session: string) {
  const header = activeBoard(page).getByTestId('agent-world-header');
  const phone = width === 'phone';
  await expect(header).toHaveCount(1);
  const part = (name: string) => header.locator(`[data-header-part="${name}"]`);
  for (const name of ['project', 'brain']) await expect(part(name), name).toBeVisible();
  for (const name of ['location', 'people', 'share']) await expect(part(name), name).toBeVisible({ visible: !phone });
  for (const name of ['search', 'new']) await expect(part(name), name).toBeVisible({ visible: phone });
  await expect(header.getByTestId('agent-world-header-more')).toHaveCount(0);
  // A guest has no project; the session's name is said in where you are.
  await expect(projectButton(page)).toHaveText('All projects');
  await expectSessionNamed(page, session);
  if (phone) {
    await expect(part('logo')).toBeVisible();
    const folded = await openProjectMenu(page);
    for (const name of ['location', 'saved', 'people']) await expect(folded.locator(`[data-header-part="${name}"]`), name).toBeVisible();
    await expect(folded.locator('[data-crumb="world"]')).toBeVisible();
    await expect(folded.locator('[data-crumb="session"]')).toHaveAttribute('title', 'Session details');
    await expect(page.getByTestId('project-switcher-share')).toBeVisible();
    await closeProjectMenu(page);
  }
  const box = (await header.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

/** The menu: the rail on a desktop; on a phone the bar of the World, its five towns and Account, and never both. */
async function expectMenu(page: import('@playwright/test').Page, width: 'phone' | 'desktop') {
  const phone = width === 'phone';
  const bar = page.getByTestId('phone-bar');
  await expect(bar).toBeVisible({ visible: phone });
  await expect(page.locator('nav.nav')).toBeVisible({ visible: !phone });
  if (!phone) return;

  const items = page.locator('[data-testid="phone-bar"] > .nav-item, [data-testid="phone-bar"] > .nav-stage > .nav-item, [data-testid="phone-bar"] .account-menu__trigger');
  await expect(items).toHaveCount(7);
  const order = await items.evaluateAll((all) => all.map((item) => (item.matches('.account-menu__trigger') ? 'account' : item.parentElement?.getAttribute('data-stage') ?? 'world')));
  expect(order).toEqual(['world', 'idea', 'make', 'run', 'measure', 'reach', 'account']);
  for (const item of await items.all()) {
    const box = (await item.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }

  // A town is flown to where the person stands; chosen again, it lists its places over the bar.
  const { pathname } = new URL(page.url());
  const make = bar.locator('[data-stage="make"]');
  const town = make.locator('> .nav-item');
  await town.click();
  await expect(town).toHaveAttribute('aria-current', 'true');
  await expect(make.getByRole('group')).toHaveCount(0);
  await town.click();
  await expect(make.getByRole('group')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(make.getByRole('group')).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(pathname);

  const account = bar.locator('.account-menu__trigger');
  await account.click();
  const popover = bar.getByRole('dialog');
  await expect(popover).toBeVisible();
  // The keyboard goes into it, and back to Account when it closes.
  await expect(popover.locator(':focus')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popover).toHaveCount(0);
  await expect(account).toBeFocused();
}

for (const theme of ['light', 'dark'] as const) {
  test(`phone 390×844 ${theme}: the one header in its phone layout, no command bar`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      ...GUEST,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await page.addInitScript((mode) => {
      localStorage.setItem('bf-theme', mode);
      document.documentElement.dataset.theme = mode;
    }, theme);
    await openLocalCanvas(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expectHeader(page, 'phone', 'Build a new website');
    await expectMenu(page, 'phone');
    // regression: there is ONLY the World — no surface strip under the header.
    await expect(activeBoard(page).getByTestId('canvas-surface-strip')).toHaveCount(0);
    await expect(activeBoard(page).getByTestId('canvas-command-bar')).toHaveCount(0);
    await expect(page.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
    await context.close();
  });

  test(`desktop 1440 ${theme}: the one header in full, its tools in the World`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      ...GUEST,
      viewport: { width: 1440, height: 1000 },
    });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await page.addInitScript((mode) => {
      localStorage.setItem('bf-theme', mode);
      document.documentElement.dataset.theme = mode;
    }, theme);
    await openLocalCanvas(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expectHeader(page, 'desktop', 'Build a new website');
    await expectMenu(page, 'desktop');
    // regression: what acts on the World stands in the World, so the header has no row of commands.
    await expect(activeBoard(page).getByTestId('canvas-command-bar')).toHaveCount(0);
    await expect(activeBoard(page).getByTestId('world-object-bar')).toBeVisible();
    await expect(page.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
    await context.close();
  });
}

test('phone 360 still draws the one header', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    ...GUEST,
    viewport: { width: 360, height: 800 },
  });
  const page = await context.newPage();
  await prepareCanvasPage(page);
  await openLocalCanvas(page, 'Floor-width canvas');
  await expectHeader(page, 'phone', 'Floor-width canvas');
  await expectMenu(page, 'phone');
  await expect(activeBoard(page).getByTestId('canvas-command-bar')).toHaveCount(0);
  await context.close();
});

test('guest bookmarks keep distinct workspaces and explicit readings', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...GUEST });
  try {
    const page = await context.newPage();
    await prepareCanvasPage(page);
    const first = randomUUID();
    const second = randomUUID();
    await page.goto('/studio/local-' + first + '?surface=graph&share=1');
    // The server redirect keeps the legacy `local-` id; the canvas page re-keys it (importing
    // the device's legacy board), so wait for that client-side replace.
    await expect(page).toHaveURL(new RegExp('/create/' + first + '\\?'));
    const entry = new URL(page.url());
    expect(entry.pathname).toBe('/create/' + first);
    expect(entry.searchParams.get('share')).toBe('1');
    // regression: `?surface=graph` named the flat board, which is gone. An old link opens the same session in the World, with no panel.
    await expect(page.getByTestId('agent-world-surface')).toBeVisible();
    await expect(page.getByTestId('agent-world-object')).toHaveCount(0);
    await page.goto('/create/' + second);
    await expect(page.getByTestId('agent-world-surface')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/create/' + second);
  } finally {
    await context.close();
  }
});

test('a guest opening the address of a private workspace cannot read its board', async ({ page, browser, baseURL, bfSession }) => {
  // One wait for a drain, and two first page loads.
  test.setTimeout(180_000);
  requireSyncRole(bfSession.current);
  await page.goto('/create/new');
  await expect(page).toHaveURL(WORKSPACE_PATH);
  const privateTitle = 'Private QA board ' + randomUUID();
  // The server holds the title, so there is something a guest could be shown.
  await renameAndSync(page, privateTitle);
  const path = new URL(page.url()).pathname;
  const context = await browser.newContext({ baseURL, ...GUEST });
  try {
    const guest = await context.newPage();
    await prepareCanvasPage(guest);
    const leaks: string[] = [];
    guest.on('response', (response) => {
      // A redirect has no body to read, and so nothing in it to leak.
      response.text().then((body) => { if (body.includes(privateTitle)) leaks.push(new URL(response.url()).pathname); }, () => undefined);
    });
    await guest.goto(path.replace('/create/', '/studio/'));
    expect(new URL(guest.url()).pathname).toBe(path);
    // A second browser profile, so the World is downloaded again before it can draw.
    await expect(guest.getByTestId('agent-world-surface')).toBeVisible({ timeout: 30_000 });
    // Settled: the board has finished opening, and the guest has a prompt to use.
    await expect(guest.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
    await expect(guest.getByText('Loading session…', { exact: true })).toHaveCount(0);
    // Nothing marks "no more answers will come" (the page keeps polling), so late ones get a fixed time to arrive.
    await guest.waitForTimeout(5_000);
    // The rail names a board only to someone who can read it, so a guest may have no title field at all: look everywhere instead.
    const shown = await guest.evaluate((title) => document.title.includes(title) || document.documentElement.outerHTML.includes(title)
      || [...document.querySelectorAll('input, textarea')].some((field) => (field as HTMLInputElement).value.includes(title)), privateTitle);
    expect(shown, 'the private title is on the guest page').toBe(false);
    expect(leaks, 'responses that carried the private title to the guest').toEqual([]);
  } finally {
    await context.close();
  }
});

test('narrow World has a working WebGL fallback', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...options: unknown[]) {
        return type.startsWith('webgl') ? null : Reflect.apply(getContext, this, [type, ...options]);
      } as typeof getContext;
    });
    await page.goto('/create/new');
    await expect(page).toHaveURL(WORKSPACE_PATH);
    // The World itself says so and stays usable (c54669dca0 removed the separate fallback page and its heading).
    const world = page.getByTestId('agent-world-surface');
    await expect(world).toBeVisible();
    await expect(world.getByTestId('agent-world-nogl')).toBeVisible();
  } finally {
    await context.close();
  }
});

async function installKit(page: Page, kit: 'react-node' | 'growth-workforce') {
  const composer = page.getByTestId('canvas-composer').filter({ visible: true }).getByRole('textbox');
  await composer.fill('/starter-kit ' + kit);
  const send = page.getByTestId('canvas-composer').filter({ visible: true }).getByRole('button', { name: 'Send to Brain', exact: true });
  await send.press('Enter');
  // Each smoke test starts with an empty guest profile, so even a deterministic kit is asked.
  await chooseLocalModels(page);
  await expect(page.getByTestId('canvas-app-workspace')).toBeVisible({ timeout: 60_000 });
}

test.describe('Web workspace preview smoke', () => {
  test.describe.configure({ timeout: 240_000 });
  test.use({ storageState: { cookies: [], origins: [] } });
  test.beforeEach(async ({ page }) => {
    await page.goto('/create/new');
    await expect(page).toHaveURL(WORKSPACE_PATH);
  });

  test('Growth Workforce opens the World to review five agents and grants', async ({ page }) => {
    await installKit(page, 'growth-workforce');
    await expect(page.getByText('No web preview', { exact: true }).first()).toBeVisible({ timeout: 120_000 });
    await page.getByRole('button', { name: 'Open World Agents' }).click();
    const world = page.getByTestId('agent-world-surface');
    await expect(world).toBeVisible();
    for (const name of ['executive', 'research', 'content', 'sales', 'knowledge']) {
      await expect(world.getByText(name, { exact: true }).filter({ visible: true }).first()).toBeVisible();
    }
    await world.getByRole('button', { name: 'Launch the agents' }).click();
    // The grants are reviewed first, with no team brief before them (2dc4a20c0 removed it: work is given to each agent).
    // Nothing can be given to an agent before they are accepted.
    const review = world.getByRole('region', { name: 'Review what this workforce asks for' });
    await expect(review).toBeVisible({ timeout: 60_000 });
    const accept = review.getByRole('button', { name: 'Accept and activate', exact: true });
    const assign = world.getByRole('textbox', { name: 'Assign', exact: true });
    await expect(accept).toBeVisible();
    // With an agent's panel open: only the review can be what keeps work from being given.
    await world.getByRole('button', { name: /^executive,/ }).click();
    await expect(world.getByRole('button', { name: /^executive,/, pressed: true })).toBeVisible();
    await expect(assign).toBeHidden();
    await accept.click();
    await expect(assign).toBeVisible();
  });

  test('a website renders inside the frame and keeps its run across workspace views', async ({ page }) => {
    await installKit(page, 'react-node');
    const path = new URL(page.url()).pathname;
    const panel = page.getByTestId('agent-world-object').filter({ visible: true });
    const readings = panel.getByTestId('agent-world-object-readings');
    const preview = readings.getByRole('button', { name: 'Preview', exact: true });
    await preview.click();
    await expect(preview).toHaveAttribute('aria-pressed', 'true');
    const frame = activeBoard(page).getByTestId('canvas-app-workspace').locator('iframe[title="Preview"]');
    const heading = frame.contentFrame().getByRole('heading', { name: /hello world/i });
    await expect(heading).toBeVisible({ timeout: 120_000 });
    const firstUrl = await frame.getAttribute('src');
    const code = readings.getByRole('button', { name: 'Code', exact: true });
    await code.click();
    await expect(code).toHaveAttribute('aria-pressed', 'true');
    // The app is a kiosk in the World, listed under its own title.
    const appTitle = (await panel.locator('.aw-otitle b').first().textContent())!.trim();
    await panel.getByTestId('agent-world-object-close').click();
    await expect(page.getByTestId('agent-world-surface')).toBeVisible();
    await expect(panel).toBeHidden();
    await openPlace(page, appTitle);
    // Reopening preserves Code. Return to Preview before checking the same run.
    await preview.click();
    await expect(preview).toHaveAttribute('aria-pressed', 'true');
    await expect(frame).toHaveAttribute('src', firstUrl!);
    await expect(heading).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(path);
    await page.reload();
    await expect(page.getByTestId('agent-world-surface')).toBeVisible();
    await openPlace(page, appTitle);
    await preview.click();
    await expect(heading).toBeVisible({ timeout: 120_000 });
  });
});
