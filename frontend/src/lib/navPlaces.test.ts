// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { iconName } from '@/components/ui/Icon';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { hrefReachable } from './destinations/useNavPlaces';
import { FOR_HIRE_NAV_GROUPS, FREELANCER_NAV_GROUPS, NAV_GROUPS, SALES_NAV_GROUPS, STAGES, navGroupsForAccountType, type NavGroup } from './navGroups';
import {
  AREA_ICONS,
  NAV_PLACES,
  accountSection,
  buildingOf,
  findActivePlace,
  firstReachable,
  groundRows,
  isActiveRow,
  placeLabelKeyOf,
  railRows,
  resolvePlaces,
  stageTarget,
  viewsOf,
  type Place,
} from './navPlaces';

/** Every destination of every account type, each once: the media kit is the sales menu's alone. */
const EVERY_GROUP: NavGroup[] = [...NAV_GROUPS, ...FOR_HIRE_NAV_GROUPS, ...SALES_NAV_GROUPS.filter(({ id }) => id === 'media')];
const placed = NAV_PLACES.flatMap((place) => place.sections.flatMap((section) => section.views.map((view) => ({ view, place }))));
const offered = (groups: readonly NavGroup[]) => [...viewsOf(groups, true).keys()];
const viewIds = (places: readonly Place[]) => places.flatMap((place) => place.sections.flatMap((section) => section.views.map((view) => view.id)));

const ALL = resolvePlaces(EVERY_GROUP, true);
const at = (pathname: string, tab = '') => {
  const { place, section, view } = findActivePlace(pathname, tab, EVERY_GROUP, ALL);
  return [place?.id, section?.id, view?.id];
};

describe('NAV_PLACES holds the whole registry', () => {
  it('puts every view of every account type in exactly one place, and names none that does not exist', () => {
    const ids = placed.map(({ view }) => view);
    expect(new Set(ids).size, 'a view is listed twice').toBe(ids.length);
    expect([...ids].sort()).toEqual(offered(EVERY_GROUP).sort());
    for (const groups of [FREELANCER_NAV_GROUPS, SALES_NAV_GROUPS]) {
      for (const id of offered(groups)) expect(ids, id).toContain(id);
    }
  });

  it('agrees with the stage each registry row declares', () => {
    const stageOf = new Map(placed.map(({ view, place }) => [view, place.stage]));
    for (const group of [...EVERY_GROUP, ...FREELANCER_NAV_GROUPS, ...SALES_NAV_GROUPS]) {
      expect(stageOf.get(group.id), group.id).toBe(group.stage);
    }
  });

  it('gives each area between one and five places', () => {
    for (const stage of STAGES) {
      const count = NAV_PLACES.filter((place) => place.stage === stage).length;
      expect(count, stage).toBeGreaterThan(0);
      expect(count, stage).toBeLessThanOrEqual(5);
    }
  });

  it('never draws two items of one header row with the same icon', () => {
    for (const place of ALL) {
      for (const row of [place.sections, ...place.sections.map((section) => section.views)]) {
        const glyphs = row.map((item) => iconName(item.icon));
        expect(new Set(glyphs).size, `${place.id}: ${glyphs.join(', ')}`).toBe(glyphs.length);
      }
    }
  });

  it('has a name in every language for each place, section and view', () => {
    const keys = new Set([
      ...ALL.flatMap((place) => [place.labelKey, ...place.sections.flatMap((section) => [section.labelKey, ...section.views.flatMap((view) => [view.labelKey, view.soloLabelKey])])]),
      ...STAGES.map((stage) => `stage.${stage}`),
      'rail.newApp',
      'rail.world',
    ]);
    for (const [locale, catalog] of Object.entries({ en, zh, es, fr, de })) {
      for (const key of keys) {
        const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalog.nav);
        expect(typeof value, `${locale}: nav.${key}`).toBe('string');
      }
    }
  });
});

describe('resolvePlaces', () => {
  it('regression: a sales account has Idea Town, with its sessions and the media kit; nobody else\'s menu has the kit', () => {
    const idea = (groups: readonly NavGroup[]) => railRows(resolvePlaces(groups, true), 'idea').map((row) => [row.id, row.views[0]!.href]);
    expect(idea(SALES_NAV_GROUPS)).toEqual([['sessions', '/create'], ['media', '/media']]);
    expect(idea(NAV_GROUPS)).toEqual([['sessions', '/create']]);
    expect(idea(FREELANCER_NAV_GROUPS)).toEqual([]);
  });

  it('drops a section and a place that lost every view', () => {
    const places = resolvePlaces(NAV_GROUPS.filter((group) => !['finance', 'reliability'].includes(group.id)), true);
    expect(places.map((place) => place.id)).not.toContain('money');
    expect(places.find((place) => place.id === 'quality')?.sections.map((section) => section.id)).toEqual(['errors', 'setup']);
  });

  it('names a place after the one view it has left', () => {
    const marketplace = resolvePlaces(SALES_NAV_GROUPS, false).find((place) => place.stage === 'reach');
    expect(marketplace).toMatchObject({ id: 'marketplace', stage: 'reach', labelKey: 'group.sales' });
  });

  it('offers an owner-only view to owners only', () => {
    const group: NavGroup = {
      id: 'finance', labelKey: 'group.finance', icon: 'billing', href: '/finance', match: ['/finance'], seat: 'CFO', stage: 'run',
      tabKind: 'query', basePath: '/finance',
      tabs: [{ id: '', labelKey: 'tab.runway', icon: 'clock' }, { id: 'reports', labelKey: 'tab.reports', icon: 'calendar', ownerOnly: true }],
    };
    expect(viewIds(resolvePlaces([group], true))).toEqual(['finance', 'finance:reports']);
    expect(viewIds(resolvePlaces([group], false))).toEqual(['finance']);
  });
});

describe('findActivePlace', () => {
  it('resolves a path and its tab to the place, section and view', () => {
    expect(at('/projects')).toEqual(['projects', 'work', 'projects']);
    expect(at('/projects', 'portfolio')).toEqual(['projects', 'plan', 'projects:portfolio']);
    expect(at('/incidents', 'oncall')).toEqual(['quality', 'setup', 'reliability:oncall']);
    expect(at('/insights/finance')).toEqual(['insights', 'costs', 'insights:/insights/finance']);
    expect(at('/create/abc')).toEqual(['sessions', 'sessions', 'create']);
  });

  it('regression: the whole World is no place: it is not called Sessions, nor put in a town', () => {
    for (const path of ['/create', '/create/']) {
      expect(findActivePlace(path, '', EVERY_GROUP, ALL), path).toEqual({ group: undefined, place: undefined, section: undefined, view: undefined });
    }
  });

  it('places a tab in the area it belongs to, not the one its page sits in', () => {
    expect(at('/projects', 'rfp')).toEqual(['customers', 'deals', 'projects:rfp']);
    expect(at('/workforce', 'qa')).toEqual(['quality', 'errors', 'workforce:qa']);
    expect(at('/insights/compliance')).toEqual(['governance', 'governance', 'insights:/insights/compliance']);
  });

  it('follows a page that has its own path as well as a tab', () => {
    expect(at('/workforce/plan')).toEqual(['team', 'grow', 'workforce:plan']);
    expect(at('/cofounder')).toEqual(['team', 'findPeople', 'workforce:cofounder']);
  });

  it('falls back to the default view for an unknown tab, and to nothing off the registry', () => {
    expect(at('/finance', 'nope')).toEqual(['money', 'money', 'finance']);
    expect(at('/nowhere')).toEqual([undefined, undefined, undefined]);
  });
});

it('regression: Idea is a bulb, and every town has an icon of its own', () => {
  expect(AREA_ICONS.idea).toBe('bulb');
  expect(new Set(Object.values(AREA_ICONS).map((icon) => iconName(icon))).size).toBe(5);
});

describe('buildingOf', () => {
  it('regression: a page\'s building is the row its town lists it by: the place, or its section where those are listed', () => {
    const at = (path: string, tab = '') => buildingOf(findActivePlace(path, tab, NAV_GROUPS, ALL));
    expect([at('/projects'), at('/projects', 'rfp'), at('/insights/delivery'), at('/settings'), at('/soc2')])
      .toEqual(['projects', 'customers', 'insights.delivery', 'account.settings', undefined]);
  });

  it('regression: City & HQ is a row of Make Town and no page\'s building', () => {
    expect(groundRows('make').map(({ id, ground }) => [id, ground])).toEqual([['city', 'city']]);
    expect(STAGES.filter((stage) => groundRows(stage).length > 0)).toEqual(['make']);
    expect(ALL.some(({ id }) => id === 'city')).toBe(false);
    for (const catalog of [en, de, es, fr, zh]) expect(catalog.nav.place.city).toBeTruthy();
  });
});

describe('railRows', () => {
  it('lists the places of an area in order', () => {
    expect(railRows(ALL, 'run').map((row) => row.id)).toEqual(['customers', 'money', 'people', 'investors', 'governance']);
  });

  it('lists the sections of Account, and leaves Settings and Admin to the account menu', () => {
    expect(railRows(ALL, 'admin').map((row) => row.id)).toEqual(['account.myWork', 'account.profile']);
    expect(accountSection('settings')?.views[0]?.href).toBe('/settings');
    expect(accountSection('admin')).toMatchObject({ labelKey: 'group.admin' });
    expect(accountSection('admin')?.views[0]?.href).toBe('/admin');
  });

  it('regression: Measure lists each of its reports, and the palette still heads them by the place', () => {
    expect(railRows(ALL, 'measure').map((row) => row.id)).toEqual(['overview', 'delivery', 'ai', 'costs', 'alerts'].map((id) => `insights.${id}`));
    const insights = NAV_GROUPS.find((group) => group.id === 'insights')!;
    expect(placeLabelKeyOf(insights, insights.tabs!.find((tab) => tab.id === '/insights/delivery'))).toBe('group.insights');
  });

  it('marks exactly one row as the open one', () => {
    for (const [pathname, id] of [['/projects', 'projects'], ['/career', 'account.profile'], ['/freelancer/timecard', 'account.myWork']] as const) {
      const active = findActivePlace(pathname, '', EVERY_GROUP, ALL);
      const open = STAGES.flatMap((stage) => railRows(ALL, stage)).filter((row) => isActiveRow(row, active));
      expect(open.map((row) => row.id)).toEqual([id]);
    }
  });
});

describe('where an area leads', () => {
  const builder = resolvePlaces(navGroupsForAccountType(false), true);

  it('regression: Run opens the Inbox, not Growth', () => {
    expect(stageTarget(builder, 'run', () => true)?.href).toBe('/inbox');
  });

  it('lands each area on a view of that area', () => {
    for (const stage of STAGES.filter((candidate) => candidate !== 'admin')) {
      const target = stageTarget(builder, stage, () => true);
      expect(builder.find((place) => viewIds([place]).includes(target!.id))?.stage, stage).toBe(stage);
    }
  });

  it('skips a view this visitor cannot open, and keeps the first when none opens', () => {
    const views = railRows(builder, 'run').flatMap((row) => row.views);
    expect(firstReachable(views, (href) => href === '/finance')?.href).toBe('/finance');
    expect(firstReachable(views, () => false)).toBe(views[0]);
  });

  it('asks the routing about the path, without the query', () => {
    expect(hrefReachable('/settings?sub=workspace', true)).toBe(true);
    expect(hrefReachable('/settings?sub=workspace', false)).toBe(false);
    expect(hrefReachable('/workforce?tab=roles', false)).toBe(true);
  });
});

describe('the other menus use the same names', () => {
  it('heads a palette row with its place', () => {
    const projects = NAV_GROUPS.find((group) => group.id === 'projects')!;
    expect(placeLabelKeyOf(projects)).toBe('group.projects');
    expect(placeLabelKeyOf(projects, projects.tabs!.find((tab) => tab.id === 'rfp'))).toBe('place.customers');
    expect(placeLabelKeyOf({ ...projects, id: 'unplaced' })).toBe('group.projects');
  });
});
