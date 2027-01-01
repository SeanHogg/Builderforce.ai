import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

/** jsdom lays nothing out, so this holds the rules that keep the account menu inside the window: what is under it comes off its height. */
const css = readFileSync(resolve(__dirname, 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r/g, '');
/** The bodies of every rule with exactly this selector, the page's own first. */
const rules = (selector: string) => css.split('}').flatMap((rule) => {
  const at = rule.lastIndexOf('{');
  return at > 0 && rule.slice(0, at).split(/[{};]/).at(-1)!.trim() === selector ? [rule.slice(at + 1)] : [];
});

it('regression: the menu opened from the rail is measured by the whole menu column, not by its own button', () => {
  expect(rules('.account-menu--rail').join()).toContain('position: static');
  const [desktop] = rules('.account-menu--rail .account-menu__popover');
  expect(desktop).toContain('bottom: 8px');
  expect(desktop).toContain('max-height: calc(100% - 16px)');
});

it('regression: the phone has the bar\'s rule for it, and none of the rail\'s', () => {
  expect(rules('.account-menu--rail .account-menu__popover')).toHaveLength(1);
  // The two heights are the ones the row and the foot are drawn with.
  expect(rules('.account-menu--rail .account-menu__trigger')[0]).toContain('min-height: var(--nav-account-height)');
  expect(rules('.nav-foot')[0]).toContain('min-height: var(--nav-foot-height)');
});
