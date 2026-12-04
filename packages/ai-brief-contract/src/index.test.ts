import { describe, expect, it } from 'vitest';
import {
  AI_BRIEF_ROUTES,
  BRIEF_EMAIL_CATEGORY,
  BRIEF_PATHS,
  RADAR_CATEGORIES,
  isBriefDate,
  isRadarCategory,
} from './index';

describe('isBriefDate', () => {
  it('accepts a real calendar date', () => {
    expect(isBriefDate('2026-12-04')).toBe(true);
    expect(isBriefDate('2028-02-29')).toBe(true);
  });
  it('rejects impossible dates and loose shapes', () => {
    expect(isBriefDate('2026-02-30')).toBe(false);
    expect(isBriefDate('2027-02-29')).toBe(false);
    expect(isBriefDate('2026-13-01')).toBe(false);
    expect(isBriefDate('2026-1-4')).toBe(false);
    expect(isBriefDate('2026-12-04T00:00:00Z')).toBe(false);
    expect(isBriefDate('')).toBe(false);
  });
});

describe('isRadarCategory', () => {
  it('accepts every declared category and nothing else', () => {
    for (const category of RADAR_CATEGORIES) expect(isRadarCategory(category)).toBe(true);
    expect(isRadarCategory('invented')).toBe(false);
    expect(isRadarCategory('')).toBe(false);
  });
});

describe('route table', () => {
  it('builds dated paths', () => {
    expect(AI_BRIEF_ROUTES.issue('2026-12-04')).toBe('/api/ai-brief/issues/2026-12-04');
    expect(BRIEF_PATHS.issue('2026-12-04')).toBe('/blog/brief/2026-12-04');
  });
  it('uses the digests preference as the email category', () => {
    expect(BRIEF_EMAIL_CATEGORY).toBe('digests');
  });
});
