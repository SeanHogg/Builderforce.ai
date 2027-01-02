import type { BrowserContext, Page } from '@playwright/test';

/** A page that no longer answers must not hold up the report of the failure. */
const ANSWER_MS = 5_000;

/**
 * What a failed page was showing, for what its picture does not say: the product's error screen with the stack it keeps folded, and
 * where the keyboard was. The address is without its query, which can carry an invitation.
 */
export async function describePage(page: Page): Promise<string> {
  const { origin, pathname } = new URL(page.url());
  const lines = [`page: ${origin === 'null' ? page.url() : origin + pathname}`];
  let timer: NodeJS.Timeout | undefined;
  try {
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer in ${ANSWER_MS} ms`)), ANSWER_MS); });
    const shown = await Promise.race([late, page.evaluate(() => {
      const focused = document.activeElement;
      // The error screen (`ErrorBoundary`) is the only page that keeps a stack in a folded part.
      const stack = [...document.querySelectorAll('details > pre')].find((part) => /^\s*\w*Error\b/.test(part.textContent ?? ''));
      return {
        focus: focused && `${focused.tagName.toLowerCase()} testid=${focused.getAttribute('data-testid')} label=${focused.getAttribute('aria-label')}`,
        stack: stack?.textContent?.trim(),
      };
    })]);
    lines.push(`keyboard: ${shown.focus ?? 'nowhere'}`);
    if (shown.stack) lines.push(`error screen:\n${shown.stack}`);
  } catch (error) {
    lines.push(`could not be read: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    clearTimeout(timer);
  }
  return lines.join('\n');
}

/** Every page a test left open, in the contexts it made itself as well. */
export async function describeOpenPages(contexts: readonly BrowserContext[]): Promise<string> {
  const pages = contexts.flatMap((context) => context.pages());
  return (await Promise.all(pages.map(describePage))).join('\n\n');
}
