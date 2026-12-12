import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { diagramFences } from './diagramFences';

const bar = JSON.stringify({ type: 'bar', series: [{ name: 'a', data: [1, 2] }] });

describe('diagramFences', () => {
  it('registers the three rich fences', () => {
    expect(Object.keys(diagramFences({})).sort()).toEqual(['chart', 'chart3d', 'mermaid']);
  });

  it('regression: the card reads its copy from the host bundle (diag.*) and falls back to English', () => {
    const Chart = diagramFences({ 'diag.showSource': 'Quelltext anzeigen' }).chart!;
    const html = renderToStaticMarkup(createElement(Chart, { code: bar }));
    expect(html).toContain('Quelltext anzeigen');
    expect(html).toContain('Copy');
  });
});
