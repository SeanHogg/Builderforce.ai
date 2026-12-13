import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MermaidBlock } from './MermaidBlock';
import { DEFAULT_DIAGRAM_LABELS } from './labels';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

async function mountRejecting(labels?: { invalidDiagram: string }): Promise<HTMLElement> {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  const loadMermaid = async () => ({ initialize: () => {}, render: async () => { throw new Error(''); } });
  await act(async () => { root!.render(<MermaidBlock code="graph" labels={labels} loadMermaid={loadMermaid} />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return host;
}

describe('MermaidBlock - the reason when Mermaid gives none', () => {
  it('regression: the host-supplied label is shown, not a hard-coded English string', async () => {
    const el = await mountRejecting({ invalidDiagram: 'Ungültiges Diagramm' });
    expect(el.textContent).toContain('Ungültiges Diagramm');
  });

  it('falls back to the English default label when the host supplies none', async () => {
    const el = await mountRejecting();
    expect(el.textContent).toContain(DEFAULT_DIAGRAM_LABELS.invalidDiagram);
  });
});
