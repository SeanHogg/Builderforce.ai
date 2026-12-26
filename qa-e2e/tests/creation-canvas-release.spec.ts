import { openPlace, prepareCanvasPage } from '../src/canvasNavigation';
import { expect, test, type Page } from '@playwright/test';

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance; skipped in customer-project mode');
test.beforeEach(async ({ page }) => prepareCanvasPage(page));

async function openOutline(page: Page) {
  const tour = page.getByRole('region', { name: 'Guided tour' });
  const dismiss = tour.getByRole('button', { name: 'Not now', exact: true });
  if (await dismiss.isVisible()) await dismiss.click();
  const outline = { name: 'Accessible canvas outline', exact: true };
  const more = page.getByRole('button', { name: 'More session actions', exact: true });
  if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
  await page.getByTestId('canvas-more-menu').getByRole('button', outline).click();
}

async function openLocalCanvas(page: Page) {
  await page.goto('/create/new');
  await expect(page).toHaveURL(/\/create\/(?:local-)?[a-f0-9-]+/);
  await expect(page.getByTestId('canvas-session-title')).toBeVisible();
}

test.describe('Creation Canvas deployed product matrix', () => {
  test('Website publish and Video generation execute adapters and surface terminal deliverables', async ({ page }) => {
    const sessionId = '11111111-1111-4111-8111-111111111111';
    const websiteId = '22222222-2222-4222-8222-222222222222';
    const projectObjectId = '33333333-3333-4333-8333-333333333333';
    const videoId = '44444444-4444-4444-8444-444444444444';
    let publishedAssets = false;
    let generatedVideo = false;
    const objects = [
      { id: websiteId, kind: 'website', resourceType: null, resourceId: null, canvasData: { x: 120, y: 120 }, content: { title: 'Launch site', websiteHeadline: 'Ship the idea', websiteBody: 'A real deployed outcome.', websiteCta: 'Begin', websiteAccent: '#3978f6' } },
      { id: projectObjectId, kind: 'project', resourceType: 'project', resourceId: '77', canvasData: { x: 560, y: 120 }, content: { title: 'Launch project', status: 'Active' } },
      { id: videoId, kind: 'video', resourceType: null, resourceId: null, canvasData: { x: 120, y: 560 }, content: { title: 'Launch video', prompt: 'A bright product reveal', maxFrames: 1 } },
    ];

    // The board's cards and title come from the sync pull, and its edits leave through the sync push (057a1dd8e). Neither may reach the server.
    await page.route('**/api/sync/v1/pull', async (route) => {
      const { destination, boardIds } = route.request().postDataJSON() as { destination: unknown; boardIds?: string[] };
      if (!boardIds?.includes(sessionId)) return route.fallback();
      const at = new Date().toISOString();
      const record = (entityType: string, id: string, payload: object) => ({ id, entityType, schemaVersion: 1, version: 1, destination, occurredAt: at, updatedAt: at, payload });
      return route.fulfill({ json: { records: [
        record('canvas-board', sessionId, { title: 'Delivery E2E', canvasRevision: 1 }),
        ...objects.map(({ id, ...object }) => record('canvas-object', id, { boardId: sessionId, ...object })),
        record('canvas-edge', '55555555-5555-4555-8555-555555555555', { boardId: sessionId, source: websiteId, target: projectObjectId, kind: 'delivery', data: { label: 'publishes', metadata: {} } }),
      ] } });
    });
    await page.route('**/api/sync/v1/push', (route) => {
      const { events } = route.request().postDataJSON() as { events: { eventId: string }[] };
      return route.fulfill({ json: { receipts: events.map(({ eventId }) => ({ eventId, status: 'accepted', receivedAt: new Date().toISOString() })) } });
    });
    await page.route('**/api/creation-sessions/quotas', (route) => route.fulfill({ json: { usage: { sessions: 1, templates: 0 }, limits: { sessions: 20, collaboratorsPerSession: 10, templates: 10, historyPerSession: 50, datasetRows: 500, realtimeEditors: 10, artifactBytesPerSession: 10_000_000 } } }));
    await page.route(`**/api/creation-sessions/${sessionId}*`, async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.includes('/timeline')) return route.fulfill({ json: request.method() === 'GET' ? { messages: [], lastId: 0, hasMore: false } : { id: 1, clientMessageId: 'e2e', messageRole: 'system', body: 'saved', metadata: {}, createdBy: null, createdAt: new Date().toISOString() } });
      if (url.includes('/outcomes')) return route.fulfill({ json: { recorded: true, duplicate: false } });
      if (url.includes('/presence')) return route.fulfill({ json: { revision: 1, currentUserId: 'e2e-user', members: [] } });
      if (url.includes('/graph')) return route.fulfill({ json: { revision: 2, savedAt: new Date().toISOString() } });
      if (request.method() !== 'GET') return route.fulfill({ json: {} });
      return route.fulfill({ json: {
        session: { id: sessionId, title: 'Delivery E2E', description: null, status: 'active', preview: null, revision: 1, canvasRevision: 1, lastActivityAt: new Date().toISOString(), createdAt: new Date().toISOString(), role: 'owner' },
        role: 'owner', currentUserId: 'e2e-user', projectIds: [77], members: [], personalViewport: null,
        objects,
        connections: [{ id: '55555555-5555-4555-8555-555555555555', sourceObjectId: websiteId, targetObjectId: projectObjectId, kind: 'delivery', label: 'publishes' }],
      } });
    });
    await page.route('**/api/ide/projects/77/publish', async (route) => {
      publishedAssets = (await route.request().postDataBuffer())?.includes(Buffer.from('index.html')) === true;
      return route.fulfill({ json: { subdomain: 'delivery-e2e', versionToken: 'v1', assetCount: 2, totalBytes: 2048, url: 'https://delivery-e2e.builderforce.ai', pathUrl: 'https://builderforce.ai/sites/delivery-e2e' } });
    });
    await page.route('**/api/llm/models', (route) => route.fulfill({ json: { models: [{ slug: 'video-e2e', name: 'Video E2E', baseModel: 'evermind/fixture' }] } }));
    await page.route('**/api/studio/models/video-e2e/generate-media', (route) => {
      generatedVideo = true;
      return route.fulfill({ json: { model: 'evermind/fixture', modality: 'video', width: 1, height: 1, channels: 3, frameCount: 1, frames: ['//8A'], usage: { prompt_tokens: 4, completion_tokens: 1, total_tokens: 5 } } });
    });

    await page.goto(`/create/${sessionId}?surface=graph`);
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Delivery E2E');
    await openOutline(page);
    await page.getByRole('button', { name: /focus launch site/i }).click();
    await page.getByRole('button', { name: /publish live website/i }).click();
    await expect(page.getByRole('link', { name: /open published site/i })).toBeVisible();
    await expect(page.getByLabel('Deliverables').getByText(/website.*delivered/i)).toBeVisible();
    expect(publishedAssets).toBe(true);

    await page.getByRole('button', { name: /focus launch video/i }).click();
    await page.getByRole('button', { name: /generate video/i }).click();
    await expect(page.getByLabel('Deliverables').getByText(/video.*delivered/i)).toBeVisible();
    expect(generatedVideo).toBe(true);
  });

  test('tutorial, template library, structured graph, and Brain change review work without a project', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await openLocalCanvas(page);

    await page.getByRole('button', { name: /more session actions/i }).click();
    await page.getByRole('button', { name: /tutorial/i }).click();
    await page.getByRole('button', { name: 'Start tour', exact: true }).click();
    await expect(page.getByText(/1 of 6/i)).toBeVisible();
    await page.getByRole('button', { name: 'Close tour', exact: true }).click();

    await page.getByRole('button', { name: /more session actions/i }).click();
    await page.getByRole('button', { name: /^templates$/i }).click();
    await expect(page.getByText('Campaign studio', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Product discovery Marketplace/i }).click();
    await openPlace(page, 'Board');
    await expect(page.getByText('Top requested features', { exact: true }).filter({ visible: true })).toBeVisible();

    await openOutline(page);
    // A new board holds only Brain, so everything else in the outline is what the template placed.
    for (const title of ['Customer feedback', 'Top requested features', 'Feature concept set', 'Opportunity evaluation']) {
      await expect(page.getByRole('button', { name: `Focus ${title}`, exact: true })).toBeVisible();
    }

    const composer = page.getByTestId('canvas-composer').filter({ visible: true }).getByRole('textbox');
    await composer.fill('Evaluate the top requested features and the opportunity evaluation, then propose improvements');
    await page.getByRole('button', { name: /send to brain/i }).click();
    await expect(page.getByText(/review brain changes/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: /apply \d+ selected/i })).toBeEnabled();
    await page.getByRole('button', { name: /apply \d+ selected/i }).click();
    await expect(page.getByText(/reviewed brain changes applied/i)).toBeVisible();
    await context.close();
  });

  test('Workflow and Voice remain editable surfaces inside the Canvas session', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await openLocalCanvas(page);

    // A new board holds only Brain; the Campaign studio template places a workflow, as a section with its steps.
    await page.getByRole('button', { name: /more session actions/i }).click();
    await page.getByRole('button', { name: /^templates$/i }).click();
    await page.getByRole('button', { name: /^Campaign studio Marketplace/i }).click();
    await openPlace(page, 'Board');
    await openOutline(page);
    await page.getByRole('button', { name: 'Focus Campaign workflow', exact: true }).click();
    // The workflow editor focuses a section of the same board, opened from the section itself.
    await page.getByLabel('Selection actions').getByRole('button', { name: 'Focus', exact: true }).click();
    await page.getByTestId('canvas-node-frame').filter({ hasText: 'Campaign workflow' }).getByTestId('canvas-frame-open').click();
    const workflow = page.getByTestId('canvas-frame-focus');
    await expect(workflow).toBeVisible();
    await expect(workflow).toContainText('Campaign workflow');
    await workflow.getByRole('button', { name: 'Exit section' }).click();
    await expect(workflow).toBeHidden();

    await page.getByTestId('canvas-quick-add').click();
    await page.getByRole('button', { name: /^voice$/i }).click();
    await expect(page.getByText(/voice studio/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /dictate and transcribe script/i })).toBeVisible();
    await context.close();
  });

  test('keyboard, reduced-motion, high-contrast, zoom, and 360px review remain usable', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      storageState: undefined,
      reducedMotion: 'reduce',
      forcedColors: 'active',
      viewport: { width: 360, height: 800 },
    });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await openLocalCanvas(page);
    await openPlace(page, 'Board');
    await page.evaluate(() => { document.body.style.zoom = '200%'; });

    const title = page.getByTestId('canvas-session-title');
    await title.focus();
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toBeVisible();
    await expect(page.getByTestId('canvas-composer').filter({ visible: true }).getByRole('textbox')).toBeVisible();
    await openOutline(page);
    await expect(page.getByRole('complementary', { name: 'Accessible canvas outline' })).toBeVisible();
    await expect(page.locator('body')).not.toHaveCSS('overflow-x', 'scroll');
    await context.close();
  });

  test('authenticated Dashboard creates, lists, and reopens a durable Session', async ({ page }) => {
    const title = `E2E restore ${Date.now()}`;
    await page.goto('/create/new');
    await expect(page).toHaveURL(/\/create\/(?!local-)[a-f0-9-]+/);
    await page.getByTestId('canvas-session-title').fill(title);
    await page.getByTestId('canvas-session-title').blur();
    await expect(page.getByRole('status', { name: /saved/i })).toBeVisible();

    await page.goto('/dashboard');
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await page.getByText(title, { exact: true }).click();
    await expect(page.getByTestId('canvas-session-title')).toHaveValue(title);
  });

  test('legacy Brainstorm entry adapts into the canonical Canvas route', async ({ page }) => {
    // The activity tracker consumes the source marker and removes it from the final URL.
    const adapted = page.waitForURL(url => url.pathname.startsWith('/create/') &&
      url.searchParams.get('_fromCreateRoute') === '/brainstorm', { waitUntil: 'commit' });
    await page.goto('/brainstorm?prompt=Build%20a%20new%20website');
    await adapted;
    await expect(page).toHaveURL(/\/create\/(?:local-)?[a-f0-9-]{36}/, { timeout: 20_000 });
    await expect(page.getByTestId('canvas-composer').filter({ visible: true }).getByRole('textbox')).toBeVisible();
  });
});

test.describe('Guest Agent World', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a new board keeps its 3D World mounted through Flat and the App drawer', async ({ page }) => {
    await page.goto('/create/new');
    await expect(page).toHaveURL(/\/create\/(?:local-)?[a-f0-9-]{20,}/);
    const world = page.getByTestId('agent-world-surface');
    const canvas = world.locator('canvas:not([aria-hidden=true])');
    await expect(canvas).toBeVisible();
    const original = await canvas.elementHandle();
    const flat = world.getByRole('button', { name: 'Flat', exact: true });
    await expect(flat).toHaveAttribute('aria-pressed', 'false');
    await flat.click();
    await expect(world.getByRole('button', { name: '3D', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await openPlace(page, 'App');
    await expect(world.getByTestId('agent-world-drawer').getByTestId('agent-world-object')).toBeVisible();
    await expect(canvas).toHaveCount(1);
    expect(await canvas.evaluate((current, previous) => current === previous, original)).toBe(true);
  });
});
