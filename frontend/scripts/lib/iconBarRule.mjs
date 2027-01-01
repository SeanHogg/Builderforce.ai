import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';
import { stripComments } from '../../../packages/agent-tools/src/scan/stripComments.mjs';

/**
 * A row of views or actions is ONE component: `<IconBar>` (`packages/design-system/src/react/IconBar.tsx`) — an icon,
 * with its text on the selected item, one keyboard model and one look. A hand-written `role="tablist"` or
 * `role="toolbar"` is a second copy of it, so new ones fail on every surface that can draw React or DOM.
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
const ROW_ROLE = /(?<!\[)\brole["']?\s*[=:,]\s*(?:\{[^{}]*?)?["'`](tablist|toolbar)["'`]/g;

const accepts = (path) => SOURCE.test(path) && !TEST.test(path) && path !== OWNER;

function inspect(file, text, report) {
  const code = stripComments(text);
  let count = 0;
  for (const match of code.matchAll(ROW_ROLE)) {
    count += 1;
    const line = code.slice(0, match.index).split('\n').length;
    report(line, `line ${line}: draw this ${match[1]} with <IconBar> from @builderforce/design-system/react.`, `${file}#${count}`);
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
