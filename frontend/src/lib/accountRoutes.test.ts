import { describe, expect, it } from 'vitest';
import { refusedTo } from './accountRoutes';
import { navGroupsForAccountType, STAGES } from './navGroups';
import { railRows, resolvePlaces } from './navPlaces';

describe('refusedTo', () => {
  it('sends a freelancer from the canvas and the app to their own home, and leaves their pages and the public ones open', () => {
    for (const path of ['/create', '/create/abc', '/projects', '/settings/api-keys']) expect(refusedTo('freelancer', path), path).toBe('/freelancer/dashboard');
    for (const path of ['/freelancer/dashboard', '/freelancer/timecard', '/settings', '/marketplace', '/pricing']) expect(refusedTo('freelancer', path), path).toBeNull();
  });

  it('sends a sales account from the app to its hub, and leaves the canvas and the media kit open', () => {
    expect(refusedTo('sales', '/projects')).toBe('/sales');
    for (const path of ['/sales', '/create', '/create/abc', '/media', '/settings']) expect(refusedTo('sales', path), path).toBeNull();
  });

  it('refuses nothing to anybody else', () => {
    for (const type of ['standard', 'guest', undefined] as const) expect(refusedTo(type, '/create'), type).toBeNull();
  });

  it('never sends an account to a page it may not open', () => {
    for (const type of ['freelancer', 'sales'] as const) expect(refusedTo(type, refusedTo(type, '/projects')!)).toBeNull();
  });

  it.each([['freelancer', true, false], ['sales', false, true]] as const)('regression: no row of the %s menu leads to a page its guard turns back', (type, freelancer, sales) => {
    const places = resolvePlaces(navGroupsForAccountType(freelancer, false, sales), true);
    for (const row of STAGES.flatMap((stage) => railRows(places, stage))) {
      for (const view of row.views) expect(refusedTo(type, view.href.split('?')[0]!), view.href).toBeNull();
    }
  });
});
