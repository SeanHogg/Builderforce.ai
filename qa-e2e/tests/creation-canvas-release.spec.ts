import { chooseModels, openObjectPicker, openPlace, prepareCanvasPage, renameAndSync, scriptBrainRemoval } from '../src/canvasNavigation';
import { expectDrained, requireSyncRole, serverBoardsTitled } from '../src/canvasSyncChecks';
import type { Page, Request } from '@playwright/test';
import { expect, test } from '../src/sessionFixture';

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance; skipped in customer-project mode');
test.beforeEach(async ({ page }) => prepareCanvasPage(page));

async function openOutline(page: Page) {
  const tour = page.getByRole('region', { name: 'Guided tour' });
  const dismiss = tour.getByRole('button', { name: 'Not now', exact: true });
  if (await dismiss.isVisible()) await dismiss.click();
  const outline = { name: 'Accessible canvas outline', exact: true };
  const more = page.getByRole('button', { name: 'More session actions', exact: true });
  if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
  const menu = page.getByTestId('canvas-more-menu');
  await menu.getByRole('button', outline).click();
  await expect(page.getByRole('complementary', outline)).toBeVisible();
  // On a desktop the view tools keep the menu open (CanvasBoardMenuBody), over the prompt and the section header. A person closes it.
  if (await menu.isVisible()) await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.getByRole('complementary', outline)).toBeVisible();
}

/** Find an object in the outline, which reveals its card on the Board, and open the card's editor. */
async function openSettings(page: Page, title: string) {
  // An editor left open covers the header and its session menu.
  const editor = page.getByRole('dialog', { name: / — / });
  if (await editor.isVisible()) await editor.getByRole('button', { name: 'Close', exact: true }).click();
  await openOutline(page);
  await page.getByRole('button', { name: `Focus ${title}`, exact: true }).click();
  // From the keyboard: in a short Board pane a tall card's header lies under the selection toolbar.
  await page.getByRole('button', { name: `Settings for ${title}`, exact: true }).press('Enter');
  // The card's settings open short: what is particular to its kind is one step further.
  await editor.getByRole('button', { name: 'Show everything about this object', exact: true }).click();
  await expect(editor.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(title);
}

/** Put a Voice object on the open Board; its editor opens with it. */
async function addVoice(page: Page) {
  await (await openObjectPicker(page)).locator('input').fill('voice');
  await page.getByTestId('canvas-picker-voice').click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Voice note');
}

async function openLocalCanvas(page: Page) {
  await page.goto('/create/new');
  await expect(page).toHaveURL(/\/create\/(?:local-)?[a-f0-9-]+/);
  await expect(page.getByTestId('canvas-session-title')).toBeVisible();
}

test.describe('Creation Canvas deployed product matrix', () => {
  test('Website publish and Video generation execute adapters and surface terminal deliverables', async ({ page }) => {
    // Two objects, each found, opened and delivered: too long for the default 45 seconds under software rendering.
    test.setTimeout(120_000);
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

    // The board, its cards and project 77 exist only in this test. Nothing that names one of them may reach the live API: this handler
    // is registered first, so it runs last and stops whatever the handlers below do not answer.
    const invented = new RegExp(`${sessionId}|${websiteId}|${projectObjectId}|${videoId}|/projects/77\\b|projectId=77\\b|"projectId":"?77\\b`);
    const namesInvented = (request: Request) => invented.test(`${request.url()} ${request.postDataBuffer()?.toString('utf8') ?? ''}`);
    await page.route(/^https?:\/\/api\./, (route) => {
      const request = route.request();
      if (!namesInvented(request)) return route.continue();
      if (/\/api\/(?:activity|quality-ingest|marketing)\//.test(request.url())) return route.fulfill({ json: { ok: true } });
      test.info().annotations.push({ type: 'unmocked request stopped', description: `${request.method()} ${new URL(request.url()).pathname}` });
      return route.fulfill({ status: 404, json: { error: 'Not found' } });
    });
    await page.routeWebSocket(new RegExp(`/api/creation-sessions/${sessionId}/ws`), () => undefined);
    await page.route('**/api/runtime/projects/77/file-changes', (route) => route.fulfill({ json: { changes: [], running: false } }));
    await page.route('**/api/projects/77/knowledge/scopes', (route) => route.fulfill({ json: { scopes: [] } }));
    await page.route(/\/api\/agile\/ceremonies\/sessions\?.*projectId=77\b/, (route) => route.fulfill({ json: { sessions: [] } }));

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
    // The rail names an opened board from the recent list, so the list holds this one.
    const session = { id: sessionId, title: 'Delivery E2E', description: null, status: 'active', preview: null, revision: 1, canvasRevision: 1, projectIds: [77], lastActivityAt: new Date().toISOString(), createdAt: new Date().toISOString(), role: 'owner' };
    await page.route(/\/api\/creation-sessions\?/, (route) => route.fulfill({ json: { sessions: [session], hasMore: false } }));
    // A glob's `*` stops at a slash, so the board's own routes (presence, outcomes, frontier, app, …) need the expression.
    await page.route(new RegExp(`/api/creation-sessions/${sessionId}(?:[/?]|$)`), async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.endsWith('/frontier')) return route.fulfill({ json: request.postDataJSON() });
      if (url.endsWith('/app')) return route.fulfill({ json: { app: null, role: 'owner', title: 'Delivery E2E' } });
      if (url.includes('/events')) return route.fulfill({ json: { events: [], revision: 1, hasMore: false } });
      if (url.includes('/timeline')) return route.fulfill({ json: request.method() === 'GET' ? { messages: [], lastId: 0, hasMore: false } : { id: 1, clientMessageId: 'e2e', messageRole: 'system', body: 'saved', metadata: {}, createdBy: null, createdAt: new Date().toISOString() } });
      if (url.includes('/outcomes')) return route.fulfill({ json: { recorded: true, duplicate: false } });
      if (url.includes('/presence')) return route.fulfill({ json: { revision: 1, currentUserId: 'e2e-user', members: [] } });
      if (url.includes('/graph')) return route.fulfill({ json: { revision: 2, savedAt: new Date().toISOString() } });
      if (request.method() !== 'GET') return route.fulfill({ json: {} });
      return route.fulfill({ json: {
        session,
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
    await openSettings(page, 'Launch site');
    await page.getByRole('button', { name: /publish live website/i }).click();
    await expect(page.getByRole('link', { name: /open published site/i })).toBeVisible();
    await expect(page.getByLabel('Deliverables').getByText(/website.*delivered/i)).toBeVisible();
    expect(publishedAssets).toBe(true);

    await openSettings(page, 'Launch video');
    await page.getByRole('button', { name: /generate video/i }).click();
    await expect(page.getByLabel('Deliverables').getByText(/video.*delivered/i)).toBeVisible();
    expect(generatedVideo).toBe(true);
  });

  test('tutorial, template library, structured graph, and Brain change review work without a project', async ({ browser, baseURL }) => {
    // Four features in one sitting; the World's software rendering alone takes most of the default 45 seconds.
    test.setTimeout(120_000);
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
    // Brain applies what it adds by itself; only a change that can lose work, such as a removal, waits for a review.
    const removed = page.getByRole('button', { name: 'Focus Feature concept set', exact: true });
    const proposals = await scriptBrainRemoval(page, 'Feature concept set');
    await composer.fill('Evaluate the top requested features and the opportunity evaluation, then propose improvements');
    await page.getByRole('button', { name: /send to brain/i }).click();
    await chooseModels(page, 'Hybrid');
    await expect(page.getByText(/review brain changes/i)).toBeVisible({ timeout: 30_000 });
    expect(proposals()).toBe(1);
    await expect(removed).toBeVisible();
    await expect(page.getByRole('button', { name: /apply \d+ selected/i })).toBeEnabled();
    await page.getByRole('button', { name: /apply \d+ selected/i }).click();
    await expect(page.getByText(/reviewed brain changes? applied/i)).toBeVisible();
    await expect(removed).toHaveCount(0);
    await context.close();
  });

  test('Workflow and Voice remain editable surfaces inside the Canvas session', async ({ browser, baseURL }) => {
    // Template, outline, section and voice in one sitting: too long for the default 45 seconds under software rendering.
    test.setTimeout(120_000);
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

    // A guest's Voice is an editable object; recording and transcription are for a board in a workspace, and the panel says so.
    await addVoice(page);
    await expect(page.getByText(/^Save this Session to create or select a consented voice/)).toBeVisible();
    await expect(page.getByRole('button', { name: /dictate and transcribe script/i })).toHaveCount(0);
    await context.close();
  });

  test('Voice on a workspace board offers dictation and transcription', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/create/new');
    await expect(page).toHaveURL(/\/create\/(?!local-)[a-f0-9-]{36}$/);
    await openPlace(page, 'Board');
    await addVoice(page);
    await expect(page.getByRole('button', { name: /dictate and transcribe script/i })).toBeVisible();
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

  test('authenticated Dashboard creates, lists, and reopens a durable Session', async ({ page, bfSession }) => {
    // Four page loads and one wait for a drain.
    test.setTimeout(180_000);
    requireSyncRole(bfSession.current);
    const title = `E2E restore ${Date.now()}`;
    await page.goto('/create/new');
    await expect(page).toHaveURL(/\/create\/(?!local-)[a-f0-9-]{36}$/);
    const boardId = await renameAndSync(page, title);

    // The first arrival at the dashboard in a tab goes to the board last worked on (LastBoardBridge, PRD 21 §6.8).
    await page.goto('/dashboard');
    await expect(page).toHaveURL(new RegExp(`/create/${boardId}`));
    await expect(page.getByTestId('canvas-session-title')).toHaveValue(title);

    // From then on it is the dashboard, and its library is the server's own list. The rail also lists this device's boards,
    // which would prove nothing about the server.
    await page.goto('/dashboard');
    const listed = page.getByRole('dialog').getByRole('article').filter({ hasText: title });
    await expect(listed).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/dashboard$/);
    await listed.getByText(title).click();
    await expect(page).toHaveURL(new RegExp(`/create/${boardId}`));
    await expect(page.getByTestId('canvas-session-title')).toHaveValue(title);
  });

  test('legacy Brainstorm entry adapts into the canonical Canvas route', async ({ page, bfSession }) => {
    // Two page loads, the wait for a drain, and the watch on the server's list.
    test.setTimeout(240_000);
    requireSyncRole(bfSession.current);
    // The activity tracker consumes the source marker and removes it from the final URL.
    const adapted = page.waitForURL(url => url.pathname.startsWith('/create/') &&
      url.searchParams.get('_fromCreateRoute') === '/brainstorm', { waitUntil: 'commit' });
    const prompt = `Build a new website ${Date.now()}`;
    await page.goto(`/brainstorm?prompt=${encodeURIComponent(prompt)}`);
    await adapted;
    await expect(page).toHaveURL(/\/create\/(?:local-)?[a-f0-9-]{36}/, { timeout: 20_000 });
    await expect(page.getByTestId('canvas-composer').filter({ visible: true }).getByRole('textbox')).toBeVisible();
    // One link makes one board: the server lists the open one, and no second board of the same name follows it.
    await expect(page.getByTestId('canvas-session-title')).toHaveValue(prompt);
    const boardId = /\/create\/(?:local-)?([a-f0-9-]{36})/.exec(page.url())![1]!;
    await expectDrained(page, boardId, prompt);
    // The device sends the boards it holds together, or on its next 30 s timer.
    const settled = Date.now() + 35_000;
    do {
      expect(await serverBoardsTitled(page, prompt)).toEqual([boardId]);
      await page.waitForTimeout(5_000);
    } while (Date.now() < settled);
    expect(await serverBoardsTitled(page, prompt)).toEqual([boardId]);
  });

  test('a signed-in prompt gets a reply from a real model', async ({ page }) => {
    // Nothing is scripted here: the turn goes to the gateway, and a free model can take a minute to answer.
    test.setTimeout(300_000);
    await page.goto('/create/new');
    await expect(page).toHaveURL(/\/create\/(?!local-)[a-f0-9-]{36}$/);
    const composer = page.getByTestId('canvas-composer').filter({ visible: true });
    await composer.getByRole('textbox').fill('In one short sentence, what is a user interview?');
    const answered = page.waitForResponse((response) => response.url().endsWith('/llm/v1/chat/completions') && response.ok(), { timeout: 120_000 });
    // A failed step above the wait must be the error that is reported, not this promise.
    answered.catch(() => undefined);
    await composer.getByRole('button', { name: /send to brain/i }).click();
    await chooseModels(page, 'Hybrid');
    await answered;
    const transcript = page.getByRole('log', { name: 'Brain chat history' });
    // A finished reply is the only assistant row with a Copy button. A failure is a row of its own, or the banner's.
    const reply = transcript.locator('.bf-tl__item--assistant').filter({ has: page.getByRole('button', { name: 'Copy', exact: true }) });
    await expect(reply.last().locator('.bf-tl__bubble')).toHaveText(/\S/, { timeout: 120_000 });
    await expect(transcript.locator('.bf-tl__item--error')).toHaveCount(0);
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
