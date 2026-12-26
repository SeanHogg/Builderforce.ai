import { openPlace, prepareCanvasPage } from '../src/canvasNavigation';
import { randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';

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

/** The first send in a new browser is held until the person says where models run (f792c124c6). */
async function chooseLocalModels(page: Page) {
  const modes = page.getByRole('group', { name: 'How should BuilderForce run models?', exact: true });
  await modes.getByRole('button', { name: /^Local only/ }).press('Enter');
}

test('anonymous homepage prompt opens an unrestricted local Creation Session', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...GUEST });
  const page = await context.newPage();
  await prepareCanvasPage(page);
  await page.goto('/');
  await page.getByRole('textbox', { name: /ai workforce|create|describe/i }).fill('Build a new website');
  await page.getByRole('button', { name: 'Start creating', exact: true }).click();
  await chooseLocalModels(page);
  await expect(page).toHaveURL(WORKSPACE_PATH);
  await expect(page.getByTestId('canvas-session-title')).toHaveValue('Build a new website');
  await expect(page.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/assigned resources|required project/i)).toHaveCount(0);
  await expect(page.getByTestId('agent-world-surface')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('canvas-session-title')).toHaveValue('Build a new website');
  await context.close();
});

test('signed-in user can create and reopen a durable Canvas Session', async ({ page }) => {
  await page.goto('/create/new');
  await expect(page).toHaveURL(/\/create\/(?!local-)[a-f0-9-]+/);
  await expect(page.getByTestId('canvas-session-title')).toBeVisible();
  const path = new URL(page.url()).pathname;
  await expect(page.getByTestId('agent-world-surface')).toBeVisible();
  await page.goto(path.replace('/create/', '/studio/'));
  expect(new URL(page.url()).pathname).toBe(path);
  await page.reload();
  await expect(page.getByTestId('canvas-session-title')).toBeVisible();
  await expect(page.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
});

test('the QA objects are in the object picker and land on the board', async ({ page }) => {
  await page.goto('/create/new');
  await expect(page.getByTestId('canvas-session-title')).toBeVisible();

  await openPlace(page, 'Board');
  const picker = page.getByTestId('canvas-object-picker');
  if (!(await picker.isVisible())) await page.getByTestId('canvas-quick-add').click();
  await expect(picker).toBeVisible();

  // The picker's search matches on KIND as well as on the localized label, so
  // filtering here stays locale-independent.
  await picker.locator('input').fill('quality');
  for (const kind of ['testPlan', 'testCase', 'testRun', 'defect']) {
    await expect(page.getByTestId(`canvas-picker-${kind}`), `${kind} is offered`).toBeVisible();
  }

  await page.getByTestId('canvas-picker-testPlan').click();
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

for (const theme of ['light', 'dark'] as const) {
  test(`phone 390×844 ${theme}: app bar, no command bar`, async ({ browser, baseURL }) => {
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
    await expect(activeBoard(page).getByTestId('canvas-app-bar')).toBeVisible();
    // regression: there is ONLY the World — no surface strip under the app bar.
    await expect(activeBoard(page).getByTestId('canvas-surface-strip')).toHaveCount(0);
    await expect(activeBoard(page).getByTestId('canvas-command-bar')).toHaveCount(0);
    await expect(page.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
    await context.close();
  });

  test(`desktop 1440 ${theme}: command bar, no app bar`, async ({ browser, baseURL }) => {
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
    await expect(activeBoard(page).getByTestId('canvas-command-bar')).toBeVisible();
    // The app bar stays in the tree for first-paint CSS; it is not shown above 767.
    await expect(activeBoard(page).getByTestId('canvas-app-bar')).not.toBeVisible();
    await expect(page.getByTestId('canvas-composer').filter({ visible: true })).toBeVisible();
    await context.close();
  });
}

test('phone 360 still draws the app bar', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    ...GUEST,
    viewport: { width: 360, height: 800 },
  });
  const page = await context.newPage();
  await prepareCanvasPage(page);
  await openLocalCanvas(page, 'Floor-width canvas');
  await expect(activeBoard(page).getByTestId('canvas-app-bar')).toBeVisible();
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
    // `?surface=graph` is the Board, opened as the World's object panel (the board laid over its page frame).
    await expect(page.getByTestId('agent-world-object')).toBeVisible();
    await expect(page.getByTestId('canvas-board-frame').filter({ visible: true })).toHaveAttribute('data-in-panel', 'true');
    await page.goto('/create/' + second);
    await expect(page.getByTestId('agent-world-surface')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/create/' + second);
  } finally {
    await context.close();
  }
});

test('a guest opening the address of a private workspace cannot read its board', async ({ page, browser, baseURL }) => {
  await page.goto('/create/new');
  await expect(page).toHaveURL(WORKSPACE_PATH);
  const title = page.getByTestId('canvas-session-title');
  const privateTitle = 'Private QA board ' + randomUUID();
  await title.fill(privateTitle);
  await title.blur();
  await expect(title).toHaveValue(privateTitle);
  const path = new URL(page.url()).pathname;
  const context = await browser.newContext({ baseURL, ...GUEST });
  try {
    const guest = await context.newPage();
    await guest.goto(path.replace('/create/', '/studio/'));
    expect(new URL(guest.url()).pathname).toBe(path);
    await expect(guest.getByTestId('agent-world-surface')).toBeVisible();
    await expect(guest.getByTestId('canvas-session-title')).not.toHaveValue(privateTitle);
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
    // The team is briefed first, and the grants are reviewed from the brief (0fddc220c). Nothing runs before they are accepted.
    const review = world.getByRole('region', { name: 'Review what this workforce asks for' });
    await world.getByRole('textbox', { name: 'What should the team accomplish?', exact: true }).fill('Draft a post about the best opportunity in the sample sources.', { timeout: 60_000 });
    await expect(review).toBeHidden();
    await world.getByRole('button', { name: 'Review permissions and budget', exact: true }).click();
    await expect(review).toBeVisible();
    await expect(review.getByRole('button', { name: 'Accept and activate', exact: true })).toBeVisible();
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
