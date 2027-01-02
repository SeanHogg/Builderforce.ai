import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { DestinationIndex, type IndexItem } from './DestinationIndex';
import en from '@/i18n/messages/en.json';

/**
 * PRD 21 §6 — the acceptance criteria, as a test rather than as a promise.
 *
 * Three of the ten are structural and can only be defended mechanically, because
 * each is a rule the NEXT change breaks by accident rather than one this change
 * could get wrong:
 *
 *   #2  `SectionTabs`, `PillTabs` and `AdminGroupNav` have zero references.
 *   #3  No horizontal tab bar renders more than 6 items anywhere.
 *   #6  Locked destinations render visible and disabled, never hidden.
 *
 * The rest (the stage surviving a navigation, sign-in landing on the last board)
 * are behavioural and belong to their own surfaces' tests.
 */

const src = resolve(__dirname, '../..');
const read = (relative: string) => readFileSync(resolve(src, relative), 'utf8');

function item(id: string): IndexItem {
  return { id, label: id, href: `/x?tab=${id}` };
}

function renderIndex(ui: React.ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={en}>{ui}</NextIntlClientProvider>);
}

describe('PRD 21 §6 — acceptance', () => {
  it('#2 the three tab bars are gone, and the shell renders the one index', () => {
    // The components themselves: deleted. Reading them must throw.
    for (const gone of ['components/SectionTabs.tsx', 'components/PillTabs.tsx', 'components/admin/AdminGroupNav.tsx']) {
      expect(() => read(gone)).toThrow();
    }
    // And the shell imports the replacement rather than a fourth tab bar.
    expect(read('components/AppShell.tsx')).toContain("from './shell/ShellIndex'");
  });

  /**
   * §6.3, as amended (operator decision, 2026-08-12): a nested sub-menu is a tab
   * ROW at the top of its page, and past the row limit it SCROLLS on one line
   * rather than flipping to a column. The constraint that survives is the one
   * that mattered — an over-long index must never wrap into a stacked block.
   */
  it('#3 an index of any length is one row that scrolls sideways instead of wrapping', () => {
    const many = Array.from({ length: 14 }, (_, i) => item(`t${i}`));
    renderIndex(<DestinationIndex items={many} activeId="t0" ariaLabel="Sub-views" />);
    const row = screen.getByRole('navigation', { name: 'Sub-views' });
    expect(row).toHaveClass('bf-iconbar');
    expect(row.querySelectorAll('[data-iconbar-item]')).toHaveLength(14);

    const css = read('../../packages/design-system/src/iconBar.css');
    const rule = /\.bf-iconbar\s*\{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(rule).toMatch(/overflow-x:\s*auto/);
    expect(rule).not.toMatch(/flex-wrap:\s*wrap/);
  });

  it('regression: a panel draws its section and view rows above the page, not in a side column', () => {
    const panel = read('components/shell/PlaceInWorld.tsx');
    expect(panel).toMatch(/<ShellIndex \/>\s*\{children\}/);
    expect(panel).not.toContain('orientation=');
  });

  it('#6 a locked destination is visible and disabled, never hidden', () => {
    renderIndex(
      <DestinationIndex
        ariaLabel="Sub-views"
        activeId=""
        items={[item('a'), { ...item('b'), locked: true, lockedReason: 'Requires Pro' }]}
      />,
    );
    const locked = screen.getByText('b').closest('[data-iconbar-item]');
    expect(locked).not.toBeNull();
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked).toHaveAttribute('title', 'Requires Pro');
    // Disabled, not a link: it must not navigate.
    expect(locked?.tagName.toLowerCase()).not.toBe('a');
  });

  it('self-hides for a single destination, so no caller has to gate it', () => {
    const { container } = renderIndex(<DestinationIndex items={[item('only')]} activeId="only" ariaLabel="Sub-views" />);
    expect(container).toBeEmptyDOMElement();
  });

  /**
   * §3.4 — a destination inside a panel must be able to measure the PANEL.
   *
   * The panel is 440 or 660px wide inside a window that is routinely 2560px, so
   * a route that reaches for `@media (max-width: …)` asks the wrong question and
   * lays itself out for a screen it does not have. The size container is what
   * makes the right question answerable, and it lives in the primitive so no
   * destination has to remember to establish one. jsdom does not implement
   * container queries, so this asserts the seam rather than the reflow: the body
   * carries the class, and the class declares the container.
   */
  it('§3.4 the panel body is a named size container, not a viewport reader', () => {
    const panel = read('components/SlideOutPanel.tsx');
    expect(panel).toContain('className="ui-panel-body"');
    // …and never re-inlines the sizing it used to hand-roll here.
    expect(panel).not.toContain("style={{ flex: 1, overflow: 'auto', minWidth: 0, minHeight: 0 }}");

    const css = read('app/globals.css');
    const rule = /\.ui-panel-body\s*\{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(rule).toContain('container-type: inline-size');
    expect(rule).toContain('container-name: panel');
    // Containment replaces the flex sizing, so the body must restate it or the
    // destination collapses to its content height inside the drawer.
    expect(rule).toContain('overflow: auto');
    expect(rule).toContain('min-width: 0');
  });
});
