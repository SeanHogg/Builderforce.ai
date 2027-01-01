import { describe, expect, it } from 'vitest';
import { CONNECTION_ROUTERS, DEFAULT_CONNECTION_STYLE, edgeVisuals, readConnectionStyle } from './canvasConnectionStyle';

describe('the connector style', () => {
  it('regression: only the routes the World draws are offered', () => {
    expect(CONNECTION_ROUTERS).toEqual(['smoothstep', 'straight']);
  });

  it.each(['step', 'bezier'])('regression: a board saved with the %s route reads as smoothstep and keeps its line and ends', (router) => {
    const read = readConnectionStyle({ line: 'dashed', ends: 'both', router });
    expect(read).toEqual({ line: 'dashed', ends: 'both', router: 'smoothstep' });
    expect(edgeVisuals(read).type).toBe('smoothstep');
  });

  it('keeps a stored straight route', () => {
    const read = readConnectionStyle({ line: 'solid', ends: 'arrow', router: 'straight' });
    expect(edgeVisuals(read).type).toBe('straight');
  });

  it('falls back per field, and to the default for a board with no style', () => {
    expect(readConnectionStyle({ line: 'dotted', ends: 'nonsense' })).toEqual({ ...DEFAULT_CONNECTION_STYLE, line: 'dotted' });
    expect(readConnectionStyle(null)).toEqual(DEFAULT_CONNECTION_STYLE);
  });
});
