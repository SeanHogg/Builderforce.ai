import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { baseDeclarations, cssRules } from '../../../../../packages/knowledge-graph-view/src/testCss';
import { TestTopChrome } from '../testing/topChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * The World's ONE header row stays legible: the project's name never paints over where you are (the picker's `flex:none` trigger
 * once spilled out of its shrunk box, under what stood beside it), and the last place of the location is never hidden.
 */
const PROJECT = 'Spring campaign for the whole northern region';
vi.mock('@/lib/ProjectScopeContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ProjectScopeContext')>()),
  useOptionalProjectScope: () => ({ currentProjectId: 1, currentProject: { id: 1, name: PROJECT } }),
}));
const here = dirname(fileURLToPath(import.meta.url));
const SESSION = readFileSync(join(here, '../styles/sessionHeader.module.css'), 'utf8');
const HEADER = readFileSync(join(here, '../../../../../packages/knowledge-graph-view/src/viewSpec/worldHeader.css'), 'utf8');
const HIDES = /position:absolute|clip-path|display:none|visibility:hidden/;

describe('CanvasTopChrome — the World\'s one header row is legible', () => {
  it('regression: the project\'s name sits in its own box, a sibling in flow before the location, never over it', () => {
    render(<TestTopChrome worldTools title="Untitled session" />);
    const row = screen.getByTestId('agent-world-header');
    const [project, place] = Array.from(row.children);
    const name = within(project as HTMLElement).getByText(PROJECT);
    expect(place).toBe(screen.getByTestId('canvas-world-tools'));
    // Nothing between the name and the row is lifted out of flow.
    for (let node: HTMLElement | null = name; node && node !== row; node = node.parentElement) expect(node.style.position).toBe('');
    // The name is drawn once: no second copy of it laid over the first.
    expect(within(row).getAllByText(PROJECT)).toHaveLength(1);
  });

  it('regression: the project menu\'s button is no wider than its share of the row, and cuts its own name instead of spilling', () => {
    expect(baseDeclarations(SESSION, '.project button')).toContain('max-width:min(30cqw,280px)');
    expect(baseDeclarations(SESSION, '.project')).toContain('min-width:0');
    const name = baseDeclarations(SESSION, '.project :global(.lbl)');
    expect(name).toContain('overflow:hidden');
    expect(name).toContain('text-overflow:ellipsis');
    // The project box gives way, and is never `flex:none` (which would push the location under it).
    const project = baseDeclarations(HEADER, '.aw-header__project');
    expect(project).toContain('flex:0 1 auto');
    expect(project).toContain('min-width:0');
    expect(baseDeclarations(HEADER, '.aw-header__crumbs')).toContain('overflow:hidden');
  });

  it('regression: no width hides where you are: a phone has it in the project menu (`headerFold`), never cut out by a rule', () => {
    const hiding = cssRules(HEADER).filter((rule) => HIDES.test(rule.body)).flatMap((rule) => rule.selectors).filter((selector) => selector.includes('crumb'));
    expect(hiding).toEqual([]);
  });
});
