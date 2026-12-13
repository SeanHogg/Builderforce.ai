import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChartBlock } from './ChartBlock';
import { Chart3DBlock } from './Chart3DBlock';
import { MermaidBlock } from './MermaidBlock';
import { DIAGRAM_FENCES, withDiagramLabels } from './fences';
import { diagramLabelsFrom, DEFAULT_DIAGRAM_LABELS } from './labels';
import { niceTicks, pieSlices } from './chartLayout';
import { detectHostTheme } from './hostTheme';
import { resetWebglProbe } from './webglProbe';
import { DiagramCard } from './DiagramCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

async function mount(node: ReactNode): Promise<HTMLElement> {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(node); });
  return host;
}
/** Let a pending async effect (the lazy library load) settle. */
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

afterEach(() => {
  resetWebglProbe(); // the probe is memoized per module; each test mocks its own WebGL answer
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  document.body.className = '';
  document.documentElement.removeAttribute('data-theme');
});

const barSpec = JSON.stringify({ type: 'bar', title: 'Sales', categories: ['Q1', 'Q2', 'Q3'], series: [{ name: 'A', data: [1, 2, 3] }, { name: 'B', data: [3, 2, 1] }] });

describe('ChartBlock', () => {
  it('renders an <svg role="img"> labelled by the title with one mark per datum for a bar spec', () => {
    const html = renderToStaticMarkup(<ChartBlock code={barSpec} />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Sales"');
    expect((html.match(/data-mark="bar"/g) ?? []).length).toBe(6);
  });

  it('draws one mark per point for line, scatter and pie specs', () => {
    const line = renderToStaticMarkup(<ChartBlock code={JSON.stringify({ type: 'line', series: [{ name: 'a', data: [1, 2, 3, 4] }] })} />);
    expect((line.match(/data-mark="line"/g) ?? []).length).toBe(4);
    const scatter = renderToStaticMarkup(<ChartBlock code={JSON.stringify({ type: 'scatter', series: [{ name: 'a', data: [[1, 2], [3, 4]] }] })} />);
    expect((scatter.match(/data-mark="scatter"/g) ?? []).length).toBe(2);
    const pie = renderToStaticMarkup(<ChartBlock code={JSON.stringify({ type: 'pie', categories: ['x', 'y'], series: [{ name: 'a', data: [1, 3] }] })} />);
    expect((pie.match(/data-mark="slice"/g) ?? []).length).toBe(2);
  });

  it('regression: series colours come from CSS variables, never a bare literal', () => {
    const html = renderToStaticMarkup(<ChartBlock code={barSpec} />);
    expect(html).toContain('var(--bf-chart-1');
    expect(html).not.toMatch(/fill:\s*#/);
  });

  it('regression: an invalid spec shows the reason and the raw source, not a blank card', () => {
    const html = renderToStaticMarkup(<ChartBlock code={'{"type":"donut"}'} />);
    expect(html).toContain(DEFAULT_DIAGRAM_LABELS.renderFailed);
    expect(html).toContain('&quot;type&quot;');
    expect(html).toContain('bf-md__code');
    expect(html).not.toContain('<svg');
  });

  it('offers Show source and Copy in the header, with labels taken from props', () => {
    const html = renderToStaticMarkup(<ChartBlock code={barSpec} labels={{ showSource: 'Quelltext zeigen' }} />);
    expect(html).toContain('Quelltext zeigen');
    expect(html).toContain('>Copy<');
  });

  it('toggles the source open', async () => {
    const el = await mount(<ChartBlock code={barSpec} />);
    expect(el.querySelector('pre')).toBeNull();
    await act(async () => { el.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click(); });
    expect(el.querySelector('pre')?.textContent).toBe(barSpec);
  });
});

describe('MermaidBlock', () => {
  it('draws the svg mermaid returns, with strict security and the host theme', async () => {
    const initialize = vi.fn();
    const render = vi.fn(async (_id: string, _code: string) => ({ svg: '<svg data-testid="m"></svg>' }));
    document.body.classList.add('vscode-light');
    const el = await mount(<MermaidBlock code="graph TD; A-->B" loadMermaid={async () => ({ initialize, render })} />);
    await settle();
    expect(el.querySelector('[data-testid="m"]')).not.toBeNull();
    expect(initialize).toHaveBeenCalledWith({ startOnLoad: false, theme: 'default', securityLevel: 'strict' });
    expect(render.mock.calls[0]![1]).toBe('graph TD; A-->B');
  });

  it('regression: shows the loading text before mermaid answers', async () => {
    const el = await mount(<MermaidBlock code="graph TD; A-->B" loadMermaid={() => new Promise(() => {})} />);
    expect(el.textContent).toContain(DEFAULT_DIAGRAM_LABELS.rendering);
  });

  it('regression: a render failure falls back to the error line and the raw source', async () => {
    const el = await mount(<MermaidBlock code="graph TD; A--" loadMermaid={async () => ({ initialize: () => {}, render: async () => { throw new Error('Parse error on line 1\nmore'); } })} />);
    await settle();
    expect(el.textContent).toContain('Parse error on line 1');
    expect(el.textContent).not.toContain('more');
    expect(el.querySelector('pre')?.textContent).toBe('graph TD; A--');
  });

  it('regression: a library that fails to load falls back too', async () => {
    const el = await mount(<MermaidBlock code="graph TD" loadMermaid={async () => { throw new Error('chunk missing'); }} />);
    await settle();
    expect(el.textContent).toContain('chunk missing');
    expect(el.querySelector('pre')?.textContent).toBe('graph TD');
  });
});

describe('Chart3DBlock', () => {
  const spec = JSON.stringify({ type: 'bar3d', title: 'Load', data: [[1, 2], [3, 4]] });

  it('regression: an invalid spec falls back to the source without loading three', async () => {
    const loadThree = vi.fn();
    const el = await mount(<Chart3DBlock code={'{"type":"bar3d","data":[]}'} loadThree={loadThree} />);
    expect(loadThree).not.toHaveBeenCalled();
    expect(el.querySelector('pre')?.textContent).toContain('"bar3d"');
  });

  it('regression: a three.js load failure falls back to the error and the source', async () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never);
    const el = await mount(<Chart3DBlock code={spec} loadThree={async () => { throw new Error('no three'); }} />);
    await settle();
    expect(el.textContent).toContain('no three');
    expect(el.querySelector('pre')?.textContent).toBe(spec);
    getContext.mockRestore();
  });

  it('shows the data as a table when WebGL is unavailable', async () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const loadThree = vi.fn();
    const el = await mount(<Chart3DBlock code={spec} loadThree={loadThree} />);
    await settle();
    expect(loadThree).not.toHaveBeenCalled();
    expect(el.textContent).toContain(DEFAULT_DIAGRAM_LABELS.noWebgl);
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    getContext.mockRestore();
  });
});

describe('DiagramCard copy', () => {
  it('regression: a refused clipboard write shows "Copy failed" and logs the error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
    const el = await mount(<DiagramCard kind="Chart" code="x" labels={DEFAULT_DIAGRAM_LABELS}>body</DiagramCard>);
    const copy = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === DEFAULT_DIAGRAM_LABELS.copy)!;
    await act(async () => { copy.click(); await Promise.resolve(); });
    await settle();
    expect(el.textContent).toContain(DEFAULT_DIAGRAM_LABELS.copyFailed);
    expect(warn).toHaveBeenCalled();
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else delete (navigator as { clipboard?: unknown }).clipboard;
    warn.mockRestore();
  });
});

describe('fence registry and helpers', () => {
  it('DIAGRAM_FENCES names the three fences', () => {
    expect(Object.keys(DIAGRAM_FENCES).sort()).toEqual(['chart', 'chart3d', 'mermaid']);
  });

  it('withDiagramLabels binds the host copy into each renderer', () => {
    const Bound = withDiagramLabels(DIAGRAM_FENCES, { showSource: 'Mostrar código' }).chart!;
    expect(renderToStaticMarkup(<Bound code={barSpec} />)).toContain('Mostrar código');
  });

  it('diagramLabelsFrom takes translated fields and keeps English for the rest', () => {
    const labels = diagramLabelsFrom((f) => (f === 'copy' ? 'Kopieren' : undefined));
    expect(labels.copy).toBe('Kopieren');
    expect(labels.hideSource).toBe(DEFAULT_DIAGRAM_LABELS.hideSource);
  });

  it('detectHostTheme reads the VS Code body class, then data-theme', () => {
    document.body.classList.add('vscode-dark');
    expect(detectHostTheme()).toBe('dark');
    document.body.className = 'vscode-light';
    expect(detectHostTheme()).toBe('light');
    document.body.className = '';
    document.documentElement.dataset.theme = 'dark';
    expect(detectHostTheme()).toBe('dark');
  });

  it('niceTicks returns round steps covering the range', () => {
    expect(niceTicks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
  });

  it('pieSlices makes one path per positive value and a full circle for a single one', () => {
    expect(pieSlices([1, 0, 3], 50, 50, 40).length).toBe(2);
    expect(pieSlices([5], 50, 50, 40)[0]!.fraction).toBe(1);
  });
});
