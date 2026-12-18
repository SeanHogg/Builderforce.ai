import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { CanvasSurfaceProvider } from '../canvasSurfaceContext';
import { renderWithPhase } from '../phase/testPhaseProvider';
import { CanvasTopChrome } from './CanvasTopChrome';
import { WorldHeaderToolsProvider } from './worldHeaderTools';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * The World's ONE header row stays legible: the session title never paints over the phase stepper (the project picker's
 * `flex:none` trigger spilled out of its shrunk box, under the amber "Idea" step), and the stepper keeps its NAMES (the
 * mockup's stage strip) instead of folding them to bare dots and locks between 1100px and 1600px.
 */
const TITLE = 'Untitled session';
const STAGE_NAMES = ['Idea', 'Make', 'Run', 'Measure', 'Reach'];

function worldChrome() {
  return (
    <WorldHeaderToolsProvider>
      <CanvasSurfaceProvider value="knowledge">
        <CanvasTopChrome
          worldTools
          phoneViewport={false}
          topChromeRef={() => {}}
          title={TITLE}
          setSurface={vi.fn()}
          collapsed={false}
          roster={[]}
          share={{ available: false } as never}
          inviteMenu={null}
          boardMenu={null}
          notice="1 edit conflicts with a change from another tab or device. Review it in the Brain chat."
        />
      </CanvasSurfaceProvider>
    </WorldHeaderToolsProvider>
  );
}

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../styles/studioHeader.module.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The body of the container block that opens with exactly `prelude`. */
function block(prelude: string): string {
  const start = css.indexOf(`${prelude} {`);
  if (start < 0) throw new Error(`no block ${prelude}`);
  let depth = 0;
  for (let index = css.indexOf('{', start); index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    if (css[index] === '}') depth -= 1;
    if (depth === 0) return css.slice(css.indexOf('{', start) + 1, index);
  }
  throw new Error(`unclosed block ${prelude}`);
}

/** `selector { declarations }` pairs of a block body (no nested blocks inside these). */
function rules(body: string): { selector: string; declarations: string }[] {
  return body.split('}').map((chunk) => chunk.split('{')).filter((parts) => parts.length === 2)
    .map(([selector, declarations]) => ({ selector: selector!.trim(), declarations: declarations!.trim() }));
}

const WIDE = '@container (min-width:1100px)';
const BAND = '@container (min-width:1100px) and (max-width:1600px)';
const HIDES = /position:absolute|clip-path|display:none|visibility:hidden/;

describe('CanvasTopChrome — the World\'s one header row is legible', () => {
  it('regression: the session title sits in its own project box, a sibling in flow before the stepper, never over it', () => {
    renderWithPhase(worldChrome(), { phase: 'idea', signals: {} });
    const row = screen.getByTestId('studio-header-row');
    expect(row).toHaveAttribute('data-rows', 'one');
    const [project, phase] = Array.from(row.children);
    const title = within(project as HTMLElement).getByText(TITLE);
    expect(within(phase as HTMLElement).getByRole('tablist')).toBeInTheDocument();
    expect(phase!.contains(title)).toBe(false);
    // Nothing between the title and the row is lifted out of flow.
    for (let node: HTMLElement | null = title; node && node !== row; node = node.parentElement) {
      expect(node.style.position).toBe('');
    }
    // The title is drawn once: no second copy of it laid over the first.
    expect(within(row).getAllByText(TITLE)).toHaveLength(1);
  });

  it('regression: the project picker\'s trigger shrinks and clips its own name instead of spilling under the stepper', () => {
    const wide = rules(block(WIDE));
    const trigger = wide.find((rule) => rule.selector === ".header[data-rows='one'] .breadcrumb > .pill");
    expect(trigger?.declarations).toMatch(/flex:0 1 auto/);
    expect(trigger?.declarations).toMatch(/min-width:0/);
    expect(trigger?.declarations).toMatch(/overflow:hidden/);
    const status = wide.find((rule) => rule.selector === ".header[data-rows='one'] > .status");
    expect(status?.declarations).toMatch(/overflow:hidden/);
    // The project box gives way but keeps a floor, and is never `flex:none` (which would push the stepper over it).
    const project = wide.find((rule) => rule.selector === ".header[data-rows='one'] > .project");
    expect(project?.declarations).toMatch(/flex:0 1 auto/);
    expect(project?.declarations).toMatch(/min-width:\d/);
  });

  it('regression: every phase step shows its name in the World header', () => {
    renderWithPhase(worldChrome(), { phase: 'idea', signals: {} });
    const tabs = within(screen.getByTestId('studio-header-row')).getAllByRole('tab');
    expect(tabs).toHaveLength(STAGE_NAMES.length);
    tabs.forEach((tab, index) => {
      // The name is the step's second child: the selector the one-row header keeps visible.
      expect(tab.children[1]).toHaveTextContent(STAGE_NAMES[index]!);
    });
  });

  it('regression: the phase names are not visually hidden on the World header between 1100px and 1600px', () => {
    for (const prelude of [WIDE, BAND]) {
      for (const rule of rules(block(prelude))) {
        if (rule.selector.includes('.phase') && rule.selector.includes('span')) {
          expect(rule.declarations, `${prelude} ${rule.selector}`).not.toMatch(HIDES);
        }
      }
    }
    // And they override the stepper's own narrow-window fold (`phase.module.css`) in this row.
    const keep = rules(block(WIDE)).find((rule) => rule.selector === ".header[data-rows='one'] .phase [role='tab'] span:nth-child(2)");
    expect(keep?.declarations).toMatch(/display:inline/);
  });
});
