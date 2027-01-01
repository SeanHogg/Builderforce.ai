import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';
import { stripComments } from '../../../packages/agent-tools/src/scan/stripComments.mjs';

/**
 * A row of views or actions is ONE component: `<IconBar>` (`packages/design-system/src/react/IconBar.tsx`) — an icon,
 * with its text on the selected item, one keyboard model and one look. A hand-written `role="tablist"` or
 * `role="toolbar"`, a `ds-tabs` row with `role="group"`, or a box with an `aria-label`, no role and a run of buttons, is a
 * second copy of it, so new ones fail on every surface that can draw React or DOM.
 *
 * The baseline names a file and how many it holds (`<file>#1`, `<file>#2`, …), never a line: an edit elsewhere in the
 * file moves nothing, a conversion only removes entries (which passes), and one more in the same file is a new entry.
 */
const OWNER = 'packages/design-system/src/react/IconBar.tsx';
const SOURCE = /^(?:frontend|packages\/[^/]+|clients\/[^/]+(?:\/webview)?)\/src\/.+\.[cm]?[jt]sx?$/;
const TEST = /\.(?:test|spec|test-util)\.[cm]?[jt]sx?$/;
/**
 * The role as JSX (`role="tablist"`, `role={on ? 'tablist' : undefined}`), as an object key (`role: 'toolbar'`) or as a
 * DOM call (`setAttribute('role', 'toolbar')`). `[role="tablist"]` is a selector that reads one, not markup that makes one.
 */
const role = (names) => `(?<!\\[)\\brole["']?\\s*[=:,]\\s*(?:\\{[^{}]*?)?["'\`](${names})["'\`]`;
/** The mockup's tab row class, as a class name: `.ds-tabs` is a selector or prose. */
const DS_TABS = '(?<![.\\w-])ds-tabs(?![\\w-])';
/** The rest of one element: it stops at the next tag (an arrow function's `=>` is not one). */
const SAME_ELEMENT = '(?:[^<>]|=>){0,400}?';
/** One whole element with no element of its own kind in it. */
const whole = (tag) => `<${tag}\\b(?:(?!</?${tag}\\b)[\\s\\S]){0,1200}?</${tag}>\\s*`;
/**
 * A box that is named as a row but has no role, and holds three or more buttons one after the other, with or without a count
 * or title before them. An unnamed run of buttons is left alone: that is how the foot of a dialog or a form looks.
 */
const NAMED_BUTTONS = `<(?:div|span|nav|section)\\b(?=${SAME_ELEMENT}\\baria-label=)(?!${SAME_ELEMENT}\\brole=)${SAME_ELEMENT}>\\s*(?:${whole('span')})?(?:${whole('button')}){3}`;
/**
 * A tab strip or toolbar by its role, a `ds-tabs` row that calls itself a group, with the two attributes in either order, or
 * a named row of buttons.
 */
const HAND_MADE_ROW = new RegExp(
  [role('tablist|toolbar'), `${DS_TABS}${SAME_ELEMENT}${role('group')}`, `${role('group')}${SAME_ELEMENT}${DS_TABS}`, NAMED_BUTTONS].join('|'),
  'g',
);

const accepts = (path) => SOURCE.test(path) && !TEST.test(path) && path !== OWNER;

function inspect(file, text, report) {
  const code = stripComments(text);
  let count = 0;
  for (const match of code.matchAll(HAND_MADE_ROW)) {
    count += 1;
    const line = code.slice(0, match.index).split('\n').length;
    report(line, `line ${line}: draw this ${match[1] ?? (match[0].startsWith('<') ? 'row of buttons' : 'ds-tabs group')} with <IconBar> from @builderforce/design-system/react.`, `${file}#${count}`);
  }
}

export const iconBarRule = {
  ...sourceRule('check:icon-bar', ['frontend/src', 'packages', 'clients'], accepts, inspect),
  ratchet: {
    name: 'check-icon-bar', baseline: 'frontend/scripts/.icon-bar-baseline.txt', decisions: {},
    unit: 'hand-made tab strip(s) or toolbar(s)',
    header: 'Tab strips and toolbars written by hand instead of <IconBar>, by file and count. Shrink-only.',
    fixHint: 'Render <IconBar> (mode="tabs" | "toggle" | "actions") and pass the items; it owns the roles, keys and look.',
  },
};
