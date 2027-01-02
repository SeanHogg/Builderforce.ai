import { describe, expect, it, vi } from 'vitest';
import { NAV_GROUPS } from '@/lib/navGroups';
import { findActivePlace, resolvePlaces } from '@/lib/navPlaces';

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/reportError')>(),
  recordedFailure: (what: string, fallback: unknown) => (error: unknown) => { report(what, error); return fallback; },
}));

const { placeNeeds, townNeeds } = await import('./placeNeeds');

const places = resolvePlaces(NAV_GROUPS, true);

describe('what waits in each town', () => {
  it('counts an alert at the place whose page it opens, its tab included', () => {
    const byPath = findActivePlace('/projects', '', NAV_GROUPS, places).place!;
    const byTab = findActivePlace('/projects', 'rfp', NAV_GROUPS, places).place!;
    expect(byTab.id).not.toBe(byPath.id);
    const needs = placeNeeds(['/projects', '/projects', '/projects?tab=rfp'], NAV_GROUPS, places);
    expect(needs.get(byPath.id)).toBe(2);
    expect(needs.get(byTab.id)).toBe(1);
  });

  it('a town\'s count is the sum of its places\'', () => {
    const needs = placeNeeds(['/projects', '/projects?tab=rfp'], NAV_GROUPS, places);
    expect(townNeeds(needs, places, 'make')).toBe(1);
    expect(townNeeds(needs, places, 'run')).toBe(1);
    expect(townNeeds(needs, places, 'reach')).toBe(0);
  });

  it('regression: Measure counts an alert at the one building it waits at, and the town counts it once', () => {
    const needs = placeNeeds(['/alerts', '/insights/finance', '/insights/finance'], NAV_GROUPS, places);
    expect([...needs]).toEqual([['insights.alerts', 1], ['insights.costs', 2]]);
    expect(townNeeds(needs, places, 'measure')).toBe(3);
  });

  it('an alert that opens no place is counted in no town', () => {
    expect(placeNeeds(['/nowhere-at-all'], NAV_GROUPS, places).size).toBe(0);
    expect(report).not.toHaveBeenCalled();
  });

  it('regression: a link that is no address is reported once, and the other alerts are still counted', () => {
    const count = () => placeNeeds(['http://[', '/projects'], NAV_GROUPS, places);
    expect([...count().values()]).toEqual([1]);
    expect([...count().values()]).toEqual([1]);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.stringContaining('http://['), expect.anything());
  });
});
