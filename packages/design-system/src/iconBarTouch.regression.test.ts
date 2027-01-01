import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'iconBar.css'), 'utf8');
const at = css.indexOf('@media (hover: none) {');
const touch = css.slice(at, css.indexOf('\n}', at));
const ROW = ".bf-iconbar[data-mode='actions']:not([data-orientation='vertical'])";

/** The declarations of the touch rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const start = touch.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(0);
  return touch.slice(start, touch.indexOf('}', start));
}

describe('regression: on a touch screen an action says what it does before the tap', () => {
  it('draws the text of every action in a row', () => {
    const label = rule(`${ROW} .bf-iconbar__item:not([data-shown]) .bf-iconbar__label`);
    for (const line of ['position: static;', 'width: auto;', 'height: auto;', 'clip-path: none;']) expect(label).toContain(line);
  });

  it('shortens the texts that do not fit instead of overflowing, and never the icon', () => {
    expect(rule(`${ROW} .bf-iconbar__item:not([data-shown], [data-selected='true'])`)).toContain('flex-shrink: 1;');
    expect(rule(`${ROW} .bf-iconbar__item:not([data-shown]) .bf-iconbar__label`)).toMatch(/min-width: 0;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;/);
    expect(rule(`${ROW} .bf-iconbar__item > svg`)).toContain('flex: none;');
  });

  it('changes rows of actions only: tabs, toggles and columns keep their look', () => {
    const selectors = [...touch.matchAll(/^ {2}(\.[^{]+) \{/gm)].map((match) => match[1]!);
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.filter((selector) => !selector.startsWith(ROW))).toEqual([]);
  });
});
