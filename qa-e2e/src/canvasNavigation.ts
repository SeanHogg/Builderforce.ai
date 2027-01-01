import { expect, type Locator, type Page } from '@playwright/test';
import { DRAIN_TIMEOUT } from './canvasSyncChecks';

/** Optional invitations must be dismissed through the product's own controls. */
export async function prepareCanvasPage(page: Page) {
  const consent = page.getByRole('button', { name: 'Necessary only', exact: true });
  await page.addLocatorHandler(consent, () => consent.click());
  const invitation = page.locator('[data-guest-wall-overlay="shell"]');
  await page.addLocatorHandler(invitation, () => invitation.getByRole('button', { name: 'Close', exact: true }).click());
  // The dashboard offers setup to a workspace OWNER who has not finished it (useOnboardingPrompt).
  const onboarding = page.getByRole('button', { name: 'Close onboarding', exact: true });
  await page.addLocatorHandler(onboarding, () => onboarding.click());
  // The World's first-visit introduction is a modal over everything in the World, the outline included. The session menu belongs to the
  // header, over the World: while it is open a person skips the introduction with Escape, and the menu stays.
  const introduction = page.getByTestId('agent-world-coach');
  await page.addLocatorHandler(introduction, async () => {
    if (await page.getByTestId('canvas-more-menu').isVisible()) await page.keyboard.press('Escape');
    // The account invitation can open over the introduction at any moment. A click would then retry under it until the test's own wait
    // ran out, since no other handler runs inside this one.
    else await introduction.getByRole('button', { name: 'Skip', exact: true }).dispatchEvent('click');
  });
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

/** An object's settings panel, whatever its kind. */
const settingsPanel = (page: Page) => page.locator('[role="dialog"][data-testid^="canvas-node-panel-"]');

/**
 * Pick a kind and put it on the World's ground. The ground waits for a spot, and Enter takes the middle; with no ground drawn yet
 * the object goes there by itself. Either way its settings open with it, and are returned.
 */
export async function addObject(page: Page, kind: string): Promise<Locator> {
  const picker = await openObjectPicker(page);
  await picker.locator('input').fill(kind);
  await page.getByTestId(`canvas-picker-${kind}`).click();
  const spot = page.getByTestId('aw-field-notice');
  const settings = settingsPanel(page);
  await expect(spot.or(settings).first()).toBeVisible();
  if (await spot.isVisible()) await spot.press('Enter');
  await expect(settings).toBeVisible();
  return settings;
}

/** Add an object, close its settings and open the object itself by its title, in the World's object panel. */
export async function openNewObject(page: Page, kind: string): Promise<void> {
  const settings = await addObject(page, kind);
  const title = await settings.getByRole('textbox', { name: 'Name', exact: true }).inputValue();
  await settings.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(settings).toBeHidden();
  await openPlace(page, title);
  await expect(page.getByTestId('agent-world-object')).toBeVisible();
}

/** The World's object picker, opened if it is not already. */
export async function openObjectPicker(page: Page): Promise<Locator> {
  const picker = page.getByTestId('canvas-object-picker');
  if (!(await picker.isVisible())) await page.getByTestId('canvas-quick-add').click();
  await expect(picker).toBeVisible();
  return picker;
}

/** Name the open board. What was typed is then in the title, not in whatever took the keyboard meanwhile. */
export async function renameBoard(page: Page, title: string): Promise<void> {
  const name = page.getByTestId('canvas-session-title');
  await name.fill(title);
  await name.blur();
  await expect(name).toHaveValue(title);
}

/** The first send in a new browser is held until the person says where models run (f792c124c6). */
export async function chooseLocalModels(page: Page) {
  await chooseModels(page, 'Local only');
}

/** `Hybrid` lets a turn reach the gateway; `Local only` never does, and a browser with no model of its own then cannot answer. */
export async function chooseModels(page: Page, mode: 'Local only' | 'Hybrid') {
  const modes = page.getByRole('group', { name: 'How should BuilderForce run models?', exact: true });
  await modes.getByRole('button', { name: new RegExp(`^${mode}`) }).press('Enter');
}

/**
 * Stand in for the gateway's model: the first turn that is offered tools asks to remove the board object with this
 * title, and every other completion answers in words. What the product does with the proposal is the product's own code; whether a
 * live model happens to propose a change is not what a review test is about. Answers how many removals were proposed.
 */
export async function scriptBrainRemoval(page: Page, title: string): Promise<() => number> {
  let proposed = 0;
  await page.route('**/llm/v1/chat/completions', async (route) => {
    const body = route.request().postDataJSON() as { messages: { content: unknown }[]; tools?: { function: { name: string } }[] };
    // The board reaches the model as JSON inside a message, each inventory row in the order id, kind, title.
    const text = body.messages.map(({ content }) => (typeof content === 'string' ? content : JSON.stringify(content))).join('\n').replaceAll('\\"', '"');
    const objectId = new RegExp(`"id":"([^"]+)","kind":"[^"]+","title":"${title}"`).exec(text)?.[1];
    // Only the likeliest tools are listed on a turn; a model calls any other by name through this one.
    const remove = proposed === 0 && objectId !== undefined && body.tools?.some((tool) => tool.function.name === 'builtin_tools_invoke');
    if (remove) proposed += 1;
    const call = { name: 'builtin_tools_invoke', arguments: JSON.stringify({ name: 'canvas_delete_object', args: { objectId } }) };
    const delta = remove
      ? { role: 'assistant', tool_calls: [{ index: 0, id: 'call_remove', type: 'function', function: call }] }
      : { role: 'assistant', content: 'That is what I propose.' };
    const chunk = (choice: object) => `data: ${JSON.stringify({ id: 'scripted', object: 'chat.completion.chunk', model: 'scripted', choices: [{ index: 0, ...choice }] })}\n\n`;
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `${chunk({ delta, finish_reason: null })}${chunk({ delta: {}, finish_reason: remove ? 'tool_calls' : 'stop' })}data: [DONE]\n\n`,
    });
  });
  return () => proposed;
}

interface PushedEvent { eventId: string; entityType: string; clientEntityId: string; payload?: { title?: string } }

/**
 * Rename the open board and wait until the SERVER has accepted the new name: the push that carries it answers with an
 * `accepted` receipt for that event. The header's "Saved" alone is not proof, since it also reads "Saved here · waiting to send".
 * Returns the board's id. The caller checks the role first (`requireSyncRole`): a refused push would only run out the wait.
 */
export async function renameAndSync(page: Page, title: string): Promise<string> {
  const boardId = new URL(page.url()).pathname.split('/').pop()!;
  const accepted = page.waitForResponse(async (response) => {
    if (response.request().method() !== 'POST' || !response.url().endsWith('/api/sync/v1/push') || !response.ok()) return false;
    const { events } = response.request().postDataJSON() as { events: PushedEvent[] };
    const rename = events.find((event) => event.entityType === 'canvas-board' && event.clientEntityId === boardId && event.payload?.title === title);
    if (!rename) return false;
    const { receipts } = await response.json() as { receipts: { eventId: string; status: string }[] };
    return receipts.some(({ eventId, status }) => eventId === rename.eventId && (status === 'accepted' || status === 'duplicate'));
  }, { timeout: DRAIN_TIMEOUT });
  // A failed step above the wait must be the error that is reported, not this promise.
  accepted.catch(() => undefined);
  await renameBoard(page, title);
  await accepted;
  await expect(page.getByRole('status', { name: 'Saved', exact: true })).toBeVisible({ timeout: DRAIN_TIMEOUT });
  return boardId;
}
