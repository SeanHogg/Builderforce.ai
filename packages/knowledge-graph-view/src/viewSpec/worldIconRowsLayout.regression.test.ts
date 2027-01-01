/** The stylesheet half of the World's icon rows: a narrow row scrolls, and words opening under the pointer never move a button. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { baseDeclarations, mediaDeclarations } from '../testCss';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(join(here, file), 'utf8');
const SHELL = read('agentWorldSurface.css');
const PANEL = read('objectPanel.css');
const BAR = read('../stage/interaction/interaction.css');

it('regression: the drawer\'s tabs scroll when they do not fit, never cut off', () => {
    const tabs = baseDeclarations(SHELL, '.aw-drawer__head .aw-tabs');
    expect(tabs).toContain('border-radius:7px');
    expect(tabs).not.toMatch(/overflow(-x)?:/);
});

it('regression: the timeline has one column for play and speed, and the plot takes the free width', () => {
    expect(baseDeclarations(SHELL, '.aw-timeline')).toContain('grid-template-columns:auto auto minmax(0,1fr) auto auto');
    expect(mediaDeclarations(SHELL, '@media (max-width:760px)', '.aw-timeline')).toContain('grid-template-columns:auto auto minmax(0,1fr)');
});

it('regression: the object header is a grid, and its readings take their own row in a narrow panel', () => {
    expect(baseDeclarations(PANEL, '.aw-object .aw-ohead')).toMatch(/display:grid.*container-type:inline-size/);
    expect(mediaDeclarations(PANEL, '@container (max-width: 600px)', '.aw-ohead > .aw-readings')).toContain('grid-area:2 / 1');
});

it('regression: the action bar keeps one line on a desktop and wraps only on a phone', () => {
    expect(baseDeclarations(BAR, '.aw-actbar')).not.toContain('flex-wrap');
    expect(mediaDeclarations(BAR, '@media (max-width: 760px)', '.aw-actbar')).toContain('flex-wrap:wrap');
});
