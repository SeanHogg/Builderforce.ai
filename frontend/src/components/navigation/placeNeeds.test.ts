import { describe, expect, it } from 'vitest';
import { NAV_GROUPS } from '@/lib/navGroups';
import { findActivePlace, resolvePlaces } from '@/lib/navPlaces';
import { placeNeeds, townNeeds } from './placeNeeds';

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

  it('an alert that opens no place is counted in no town', () => {
    expect(placeNeeds(['/nowhere-at-all'], NAV_GROUPS, places).size).toBe(0);
  });
});
