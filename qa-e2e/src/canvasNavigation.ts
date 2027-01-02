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
  // The World's first-visit introduction is a modal over everything in the World, the outline included. The session menu stands over
  // the whole page: while it is open a person skips the introduction with Escape, and the menu stays.
  const introduction = page.getByTestId('agent-world-coach');
  await page.addLocatorHandler(introduction, async () => {
    if (await page.getByTestId('canvas-more-menu').isVisible()) await page.keyboard.press('Escape');
    // The account invitation can open over the introduction at any moment. A click would then retry under it until the test's own wait
    // ran out, since no other handler runs inside this one.
    else await introduction.getByRole('button', { name: 'Skip', exact: true }).dispatchEvent('click');
  });
}

/** The session's own menu: the last row of Tools, in the bar over the World's ground. Opened if it is not already. */
export async function openSessionMenu(page: Page): Promise<Locator> {
  const menu = page.getByTestId('canvas-more-menu');
  if (await menu.isVisible()) return menu;
  await page.getByTestId('world-tools-button').click();
  await page.getByTestId('world-tools-menu').getByRole('button', { name: 'More session actions', exact: true }).click();
  await expect(menu).toBeVisible();
  return menu;
}

/** The World's search, in More on its right edge, opens the same object panel as the 3D place. */
export async function openPlace(page: Page, name: string) {
  const close = page.getByTestId('agent-world-object-close');
  if (await close.isVisible()) await close.click();
  const tools = page.getByTestId('agent-world-view-tools');
  const search = tools.getByRole('searchbox');
  if (!(await search.isVisible())) {
    await tools.getByTestId('agent-world-more').locator('summary').click();
    await tools.getByTestId('agent-world-more-search').click();
  }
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

/**
 * The open session's name, in the menu's list of sessions. The menu stands as a rail of icons, and the list is beside Idea while
 * the mouse rests on it: pointing flies nowhere, so the World stays as the test left it, where a press would fly to Idea and keep
 * the list. The open session is always listed first.
 */
async function pointAtSessions(page: Page): Promise<Locator> {
  const idea = page.locator('nav.nav [data-stage="idea"]');
  const name = idea.getByTestId('canvas-session-title');
  if (await name.isVisible()) return name;
  // Away and back: a mouse already on the town does not enter it again.
  await pointAway(page);
  await idea.locator('> .nav-item').hover({ timeout: HOVER_TIMEOUT });
  return name;
}

/** Puts the list of sessions away, which lies over the left of the World. */
const pointAway = (page: Page) => page.mouse.move(640, 240);

/** What every plain `expect` of the suite waits (`expect.timeout` in the Playwright configs); `toPass` has no default of its own. */
const EXPECT_TIMEOUT = 10_000;
/**
 * On the list of sessions. A machine that draws the World in software draws about one frame a second: a hover needs several, and an
 * invitation may have to be dismissed in the middle of it. These prove that the list is there, not how fast it comes.
 */
const HOVER_TIMEOUT = 15_000;
const LIST_STEP_TIMEOUT = 5_000;
const LIST_TIMEOUT = 40_000;
/** The list may have to come up first, and then close and open again under the keyboard. */
const RENAME_TIMEOUT = 60_000;

/** The widest header that puts where you are, saved and the people into the project menu (`headerFold.tsx`). */
const HEADER_FOLDS_AT = 690;

/** The open session's name among where you are: in the header's row, or on a phone in the open project menu (`openProjectMenu`). */
export const sessionCrumb = (page: Page): Locator =>
  page.getByTestId('agent-world-location').locator('[data-crumb="session"]').filter({ visible: true });

/** The project's name in the header, which opens its menu. With no project chosen, as for a guest, it says `All projects`; the session's name is `sessionCrumb`. */
export const projectButton = (page: Page): Locator => page.getByTestId('project-menu').filter({ visible: true }).getByRole('button');

/** The chat beside the World, opened by the header's Brain if it is not: on a board it starts closed. */
export async function openBrain(page: Page): Promise<void> {
  const brain = page.getByTestId('agent-world-brain').filter({ visible: true });
  await expect(brain).toBeVisible();
  if (await brain.getAttribute('aria-pressed') !== 'true') await brain.click();
  await expect(brain).toHaveAttribute('aria-pressed', 'true');
}

/** On a phone: opens the project menu, and returns what the header folded into it. */
export async function openProjectMenu(page: Page): Promise<Locator> {
  const project = projectButton(page);
  const folded = page.getByTestId('agent-world-header-fold').filter({ visible: true });
  await expect(project).toBeVisible();
  await expect(async () => {
    // An invitation dismissed meanwhile is a press outside the menu, which closes it.
    if (await project.getAttribute('aria-expanded') !== 'true') await project.click({ timeout: 2_000 });
    await expect(folded).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: EXPECT_TIMEOUT });
  return folded;
}

/** Puts the project menu away again, by the button that opened it. */
export async function closeProjectMenu(page: Page): Promise<void> {
  const project = projectButton(page);
  if (await project.getAttribute('aria-expanded') === 'true') await project.click();
  await expect(page.getByTestId('agent-world-header-fold')).toHaveCount(0);
}

/** The open session is named on screen, at any width: in the header's row, or on a phone one press away in the project menu. */
export async function expectSessionNamed(page: Page, title: string): Promise<void> {
  const folds = page.viewportSize()!.width <= HEADER_FOLDS_AT;
  if (folds) await openProjectMenu(page);
  await expect(sessionCrumb(page)).toBeVisible();
  await expect(sessionCrumb(page)).toHaveText(title);
  if (folds) await closeProjectMenu(page);
}

/** A session is open, by this name when one is given, as the menu's list of sessions says it. For a desktop width. */
export async function expectOpenSession(page: Page, title?: string, timeout = LIST_TIMEOUT): Promise<void> {
  await expect(async () => {
    const name = await pointAtSessions(page);
    if (title === undefined) await expect(name).toBeVisible({ timeout: LIST_STEP_TIMEOUT });
    else await expect(name).toHaveValue(title, { timeout: LIST_STEP_TIMEOUT });
  }).toPass({ timeout });
  await pointAway(page);
}

/** Name the open board. What was typed is then in the title, not in whatever took the keyboard meanwhile. */
export async function renameBoard(page: Page, title: string): Promise<void> {
  await expect(async () => {
    // The list closes when the mouse is no longer on it, so each try points at it again.
    const name = await pointAtSessions(page);
    await name.fill(title, { timeout: LIST_STEP_TIMEOUT });
    // Leaving the name gives it to the session, and puts the list away.
    await name.press('Enter', { timeout: LIST_STEP_TIMEOUT });
  }).toPass({ timeout: RENAME_TIMEOUT });
  await expectOpenSession(page, title);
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
