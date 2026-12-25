import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ROVR_STARTERS } from './rovrStarters';

describe('ROVR_STARTERS', () => {
  it('regression: every starter draws the shared header glyph — 16px, 1.8 stroke, inherited colour', () => {
    for (const { icon } of ROVR_STARTERS) {
      const svg = renderToStaticMarkup(<>{icon}</>);
      expect(svg).toContain('width="16" height="16" viewBox="0 0 24 24"');
      expect(svg).toContain('stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"');
      expect(svg).toMatch(/<path d="[^"]+"/);
    }
  });
});
