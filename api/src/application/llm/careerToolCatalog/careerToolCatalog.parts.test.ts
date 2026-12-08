import { describe, expect, it } from 'vitest';
import { CAREER_TOOLS, GUEST_SAFE_CAREER_TOOLS } from '../careerToolCatalog';
import { requireResume, requireText, reviewPeriod, strArray, toCareerListing } from './helpers';
import { HRMS_TOOLS } from './hrmsTools';
import { MARKETPLACE_TOOLS } from './marketplaceTools';
import { PLANNING_TOOLS } from './careerPlanningTools';
import { RESUME_TOOLS } from './resumeTools';
import { REVIEW_TOOLS } from './reviewTools';

describe('careerToolCatalog/helpers', () => {
  it('strArray trims, drops blanks and tolerates non-arrays', () => {
    expect(strArray([' a ', '', 'b'])).toEqual(['a', 'b']);
    expect(strArray('nope')).toEqual([]);
  });

  it('requireResume rejects short text naming the argument', () => {
    expect(() => requireResume('short', 'cv')).toThrow(/`cv` is empty or too short/);
    expect(requireResume('x'.repeat(40))).toHaveLength(40);
  });

  it('requireText enforces its minimum', () => {
    expect(() => requireText('ab', 'company', 3)).toThrow(/`company` is required/);
    expect(requireText(' ab ', 'company', 2)).toBe('ab');
  });

  it('reviewPeriod defaults to the current UTC year', () => {
    expect(reviewPeriod('2024')).toBe('2024');
    expect(reviewPeriod('')).toBe(String(new Date().getUTCFullYear()));
  });

  it('toCareerListing projects the freelancer row with safe defaults', () => {
    const listing = toCareerListing({ headline: 'H', skills: ['a'], published: true, resume: { title: 'CV' } });
    expect(listing.headline).toBe('H');
    expect(listing.currency).toBe('USD');
    expect(listing.availability).toBe('open');
    expect(listing.resumeTitle).toBe('CV');
    expect(listing.published).toBe(true);
  });
});

describe('careerToolCatalog composition', () => {
  it('regression: the split groups compose to the full catalog in the original order, with unique ids', () => {
    const ids = CAREER_TOOLS.map((t) => t.tool);
    expect(ids).toEqual([
      ...RESUME_TOOLS, ...PLANNING_TOOLS, ...MARKETPLACE_TOOLS, ...HRMS_TOOLS, ...REVIEW_TOOLS,
    ].map((t) => t.tool));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('regression: only the pure groups are guest-safe', () => {
    expect(GUEST_SAFE_CAREER_TOOLS).toEqual([...RESUME_TOOLS, ...PLANNING_TOOLS].map((t) => t.tool));
    expect(GUEST_SAFE_CAREER_TOOLS).not.toContain('listing.update');
    expect(GUEST_SAFE_CAREER_TOOLS).not.toContain('hr.hrms_sync');
  });
});
