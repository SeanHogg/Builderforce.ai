import { describe, expect, it } from 'vitest';
import { SURFACE_LANDMARKS } from '@builderforce/knowledge-graph-view';
import { reviewSiteLandmark, worldPlaceRows } from './worldPlaceRows';

describe('the VS Code host\'s world places', () => {
  it('regression: the board, Project 360 and the review site stand on the same landmarks as on the web Canvas', () => {
    const rows = worldPlaceRows({ 'world.gate': 'City gate' }, [{ id: 'canvas:n1', title: 'Shop', kind: 'website', landmark: 'site' }]);
    expect(rows.map(row => [row.id, row.landmark])).toEqual([
      ['canvas:board', SURFACE_LANDMARKS.graph], ['canvas:health', SURFACE_LANDMARKS.insights],
      ['site:gate', 'gate'], ['site:office', 'office'], ['site:sources', 'sources'], ['site:depot', 'depot'],
      ['canvas:n1', 'site'],
    ]);
    expect(rows[2]!.title).toBe('City gate');
  });

  it('regression: only the review site\'s ids are review places', () => {
    expect(reviewSiteLandmark('site:gate')).toBe('gate');
    expect(reviewSiteLandmark('site:nope')).toBeUndefined();
    expect(reviewSiteLandmark('canvas:board')).toBeUndefined();
  });
});
