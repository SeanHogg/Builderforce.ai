import { describe, expect, it } from 'vitest';
import { rovrDiagramFences } from './rovrDiagramFences';

describe('rovrDiagramFences', () => {
  it('regression: Rovr renders the mermaid, chart and chart3d fences', () => {
    const fences = rovrDiagramFences('en');
    expect(Object.keys(fences).sort()).toEqual(['chart', 'chart3d', 'mermaid']);
    for (const render of Object.values(fences)) expect(typeof render).toBe('function');
  });

  it('falls back to English for a locale whose catalog has no diagram copy', () => {
    expect(Object.keys(rovrDiagramFences('de')).sort()).toEqual(['chart', 'chart3d', 'mermaid']);
  });
});
