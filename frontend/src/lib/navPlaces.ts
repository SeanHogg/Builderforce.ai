/**
 * THE MENU A PERSON SEES: five areas, a few places in each, and per place its
 * sections and views.
 *
 * It is a PROJECTION of `navGroups.ts` and declares no address. A view is named by
 * its registry id — `group` (the group's default view) or `group:tab` — so labels,
 * hrefs, feature switches, account types, `ownerOnly`, `superadminOnly` and
 * `railHidden` all stay decided by the registry. A view the registry does not offer
 * this account simply does not resolve; a section or place left empty disappears.
 *
 * Every reader uses this file: the rail, the page header, the top bar, the stage
 * arc, the palette's headings, the account menu and the World's area list.
 */

import { ADMIN_GROUP_META } from './adminGroups';
import { CANVAS_LIBRARY_PATH } from './canvas/canvasHost';
import { NAV_GROUPS, activeRouteTabId, findActiveGroup, tabHref, type ArcStage, type NavGroup, type NavTab, type Stage } from './navGroups';
import { isWorldRoute } from './workbenchPolicy';

export interface NavSectionDef {
  id: string;
  /** i18n key under `nav`. */
  labelKey: string;
  icon: string;
  /** Registry ids, `group` or `group:tab`, in display order. */
  views: readonly string[];
}

export interface NavPlaceDef {
  id: string;
  stage: Stage;
  labelKey: string;
  icon: string;
  sections: readonly NavSectionDef[];
  /** The rail lists this place's sections instead of the place itself. */
  listSections?: boolean;
}

/** Each area's icon: the towns of the menu. */
export const AREA_ICONS: Readonly<Record<ArcStage, string>> = {
  idea: 'bulb', make: 'tools', run: 'play', measure: 'insights', reach: 'megaphone',
};

export interface IdeaRow {
  id: string;
  /** Under `nav`. */
  labelKey: 'group.create' | 'rail.allSessions';
  icon: string;
  /** The page it opens; null ⇒ it starts a new session (`useNewCanvas`). */
  href: string | null;
}

/** Idea Town's places before the person's own sessions: the ONE list the menu shows and the town on the ground is built of. */
export const IDEA_ROWS: readonly IdeaRow[] = [
  { id: 'create', labelKey: 'group.create', icon: AREA_ICONS.idea, href: null },
  { id: 'sessions', labelKey: 'rail.allSessions', icon: 'folder', href: CANVAS_LIBRARY_PATH },
];

export interface GroundRow {
  id: string;
  stage: ArcStage;
  /** Under `nav`. */
  labelKey: 'place.city';
  icon: string;
  /** What of the World it is (`WorldTownPlace.ground`). */
  ground: 'city';
}

/** Places that are no page but ground of the World, before their town's own: choosing one flies there. Only an account with the World has them. */
export const GROUND_ROWS: readonly GroundRow[] = [
  { id: 'city', stage: 'make', labelKey: 'place.city', icon: 'workspace', ground: 'city' },
];

export const groundRows = (stage: Stage): GroundRow[] => GROUND_ROWS.filter((row) => row.stage === stage);

const queryViews = (group: string, tabs: readonly string[]): string[] => tabs.map((tab) => (tab ? `${group}:${tab}` : group));

export const NAV_PLACES: readonly NavPlaceDef[] = [
  // ── IDEA
  { id: 'sessions', stage: 'idea', labelKey: 'place.sessions', icon: 'canvas', sections: [
    { id: 'sessions', labelKey: 'place.sessions', icon: 'canvas', views: ['create'] },
  ] },
  { id: 'media', stage: 'idea', labelKey: 'group.library', icon: 'folder', sections: [
    { id: 'media', labelKey: 'group.library', icon: 'folder', views: ['media'] },
  ] },
  // ── MAKE
  { id: 'projects', stage: 'make', labelKey: 'group.projects', icon: 'project', sections: [
    { id: 'work', labelKey: 'section.work', icon: 'project', views: queryViews('projects', ['', 'tasks']) },
    { id: 'plan', labelKey: 'section.plan', icon: 'target', views: queryViews('projects', ['pm', 'portfolio', 'ceremonies', 'templates']) },
    { id: 'manager', labelKey: 'tab.manager', icon: 'compass', views: ['projects:manager'] },
  ] },
  { id: 'team', stage: 'make', labelKey: 'place.team', icon: 'people', sections: [
    { id: 'team', labelKey: 'place.team', icon: 'people', views: queryViews('workforce', ['', 'roles', 'teams']) },
    { id: 'meet', labelKey: 'section.meet', icon: 'video', views: queryViews('workforce', ['meetings', 'calendar', 'chats']) },
    { id: 'grow', labelKey: 'section.grow', icon: 'insights', views: queryViews('workforce', ['performance', 'plan', 'rewards']) },
    { id: 'findPeople', labelKey: 'section.findPeople', icon: 'search', views: queryViews('workforce', ['talent', 'cofounder']) },
    { id: 'agents', labelKey: 'section.agents', icon: 'bot', views: [...queryViews('workforce', ['approvals', 'coordination', 'memory', 'rehearsal']), 'orchestration'] },
  ] },
  { id: 'quality', stage: 'make', labelKey: 'group.quality', icon: 'quality', sections: [
    { id: 'errors', labelKey: 'tab.errors', icon: 'quality', views: ['quality', 'quality:feedback', 'workforce:qa'] },
    { id: 'incidents', labelKey: 'tab.incidents', icon: 'alert', views: queryViews('reliability', ['', 'monitors', 'reporting']) },
    { id: 'setup', labelKey: 'section.setup', icon: 'settings', views: ['quality:collectors', ...queryViews('reliability', ['oncall', 'escalation', 'contacts'])] },
  ] },
  { id: 'knowledge', stage: 'make', labelKey: 'group.knowledge', icon: 'knowledge', sections: [
    { id: 'knowledge', labelKey: 'group.knowledge', icon: 'knowledge', views: ['knowledge', 'knowledge:/facts', 'learning'] },
    { id: 'library', labelKey: 'group.library', icon: 'folder', views: ['knowledge:/skills', 'knowledge:/personas', 'knowledge:/prompts'] },
  ] },
  // ── RUN
  { id: 'customers', stage: 'run', labelKey: 'place.customers', icon: 'message', sections: [
    { id: 'inbox', labelKey: 'group.inbox', icon: 'mail', views: queryViews('inbox', ['', 'phone']) },
    { id: 'support', labelKey: 'group.support', icon: 'message', views: ['support', 'disputes'] },
    { id: 'deals', labelKey: 'section.deals', icon: 'briefcase', views: ['revenue', 'projects:rfp'] },
  ] },
  { id: 'money', stage: 'run', labelKey: 'place.money', icon: 'billing', sections: [
    { id: 'money', labelKey: 'place.money', icon: 'billing', views: queryViews('finance', ['', 'cashflow', 'dashboard', 'reports']) },
  ] },
  { id: 'people', stage: 'run', labelKey: 'group.people', icon: 'person', sections: [
    { id: 'people', labelKey: 'group.people', icon: 'people', views: ['people'] },
    { id: 'hiring', labelKey: 'group.hiring', icon: 'person', views: queryViews('hiring', ['', 'sourcing', 'kits', 'offers']) },
  ] },
  { id: 'investors', stage: 'run', labelKey: 'group.investor', icon: 'briefcase', sections: [
    { id: 'company', labelKey: 'section.company', icon: 'workspace', views: queryViews('investor', ['', 'listing']) },
    { id: 'raise', labelKey: 'section.raise', icon: 'target', views: queryViews('investor', ['round', 'inquiries', 'investors']) },
    { id: 'dataRoom', labelKey: 'tab.dataRoom', icon: 'folder', views: queryViews('investor', ['dataroom', 'diligence', 'pack']) },
  ] },
  { id: 'governance', stage: 'run', labelKey: 'group.governance', icon: 'shield', sections: [
    { id: 'governance', labelKey: 'group.governance', icon: 'shield', views: ['governance', 'insights:/insights/compliance'] },
  ] },
  // ── MEASURE
  { id: 'insights', stage: 'measure', labelKey: 'group.insights', icon: 'insights', listSections: true, sections: [
    { id: 'overview', labelKey: 'section.overview', icon: 'insights', views: ['insights', 'insights:/insights/snapshots', 'insights:/import'] },
    { id: 'delivery', labelKey: 'tab.delivery', icon: 'workflow', views: ['insights:/insights/delivery', 'insights:/insights/autonomy', 'insights:/insights/devex'] },
    { id: 'ai', labelKey: 'tab.ai', icon: 'sparkles', views: ['insights:/insights/ai'] },
    { id: 'costs', labelKey: 'tab.costs', icon: 'billing', views: ['insights:/insights/finance'] },
    { id: 'alerts', labelKey: 'tab.alerts', icon: 'alert', views: ['insights:/alerts'] },
  ] },
  // ── REACH
  { id: 'campaigns', stage: 'reach', labelKey: 'place.campaigns', icon: 'megaphone', sections: [
    { id: 'campaigns', labelKey: 'place.campaigns', icon: 'megaphone', views: queryViews('growth', ['campaigns', 'audiences', 'templates']) },
    { id: 'setup', labelKey: 'section.setup', icon: 'settings', views: queryViews('growth', ['', 'senders', 'brand']) },
  ] },
  { id: 'marketplace', stage: 'reach', labelKey: 'group.marketplace', icon: 'cart', sections: [
    { id: 'marketplace', labelKey: 'group.marketplace', icon: 'cart', views: ['marketplace'] },
    { id: 'sell', labelKey: 'section.sell', icon: 'insights', views: ['sales', 'sales-admin'] },
  ] },
  { id: 'developers', stage: 'reach', labelKey: 'group.developers', icon: 'tools', sections: [
    { id: 'developers', labelKey: 'group.developers', icon: 'tools', views: ['developers', 'embedded'] },
  ] },
  // ── ACCOUNT — what belongs to the person, not to the work. Settings and Admin are
  // `railHidden` in the registry, so the account menu is their door, not the rail.
  { id: 'account', stage: 'admin', labelKey: 'stage.admin', icon: 'person', listSections: true, sections: [
    { id: 'myWork', labelKey: 'section.myWork', icon: 'briefcase', views: [
      'freelancer-dashboard', 'freelancer-gigs', 'freelancer-workspace', 'freelancer-timecard', 'freelancer-earnings', 'freelancer-disputes',
    ] },
    { id: 'profile', labelKey: 'section.profile', icon: 'person', views: ['freelancer-profile', 'career'] },
    { id: 'settings', labelKey: 'group.settings', icon: 'settings', views: [
      'settings', 'settings:/settings/viewpoint', 'settings:/security', 'settings:/settings/integrations', 'settings:/settings/my-llms', 'settings:/billing', 'settings:/tenants',
    ] },
    { id: 'admin', labelKey: 'group.admin', icon: 'admin', views: queryViews('admin', ADMIN_GROUP_META.map((meta) => meta.id)) },
  ] },
];

export interface PlaceView {
  /** The registry id this view is declared by. */
  id: string;
  labelKey: string;
  icon: string;
  /** Name to use where this is the only view left: a group's default view goes by the group's own name. */
  soloLabelKey: string;
  countKey?: string | undefined;
  railHidden: boolean;
  href: string;
}

export interface PlaceSection {
  id: string;
  labelKey: string;
  icon: string;
  views: PlaceView[];
}

export interface Place {
  id: string;
  stage: Stage;
  labelKey: string;
  icon: string;
  listSections: boolean;
  sections: PlaceSection[];
}

const isDefaultTab = (group: NavGroup, tab: NavTab): boolean => tab.id === '' || tab.id === group.href;

/** The id `NAV_PLACES` names a registry row or tab by. */
export function viewId(group: NavGroup, tab?: NavTab): string {
  return tab && !isDefaultTab(group, tab) ? `${group.id}:${tab.id}` : group.id;
}

/** Every view these groups offer, by id. */
export function viewsOf(groups: readonly NavGroup[], isOwner: boolean): Map<string, PlaceView> {
  const views = new Map<string, PlaceView>();
  for (const group of groups) {
    const railHidden = group.railHidden === true;
    if (!group.tabs?.length) {
      views.set(group.id, { id: group.id, labelKey: group.labelKey, icon: group.icon, soloLabelKey: group.labelKey, railHidden, href: group.href });
      continue;
    }
    for (const tab of group.tabs) {
      if (tab.ownerOnly && !isOwner) continue;
      const id = viewId(group, tab);
      views.set(id, {
        id,
        labelKey: tab.labelKey,
        icon: tab.icon,
        soloLabelKey: id === group.id ? group.labelKey : tab.labelKey,
        countKey: tab.countKey,
        railHidden,
        href: tabHref(group, tab),
      });
    }
  }
  return views;
}

/** A section or place that lost all but one of its views is named after the one that is left. */
function named(def: NavSectionDef | NavPlaceDef, declared: number, views: readonly PlaceView[]): { labelKey: string; icon: string } {
  const only = declared > 1 && views.length === 1 ? views[0] : undefined;
  return only ? { labelKey: only.soloLabelKey, icon: only.icon } : { labelKey: def.labelKey, icon: def.icon };
}

/** The places these groups fill, empty sections and places dropped. */
export function resolvePlaces(groups: readonly NavGroup[], isOwner: boolean): Place[] {
  const offered = viewsOf(groups, isOwner);
  return NAV_PLACES.flatMap((place) => {
    const sections = place.sections.flatMap((section) => {
      const views = section.views.flatMap((id) => offered.get(id) ?? []);
      return views.length ? [{ id: section.id, ...named(section, section.views.length, views), views }] : [];
    });
    if (!sections.length) return [];
    const declared = place.sections.reduce((count, section) => count + section.views.length, 0);
    const views = sections.flatMap((section) => section.views);
    return [{ id: place.id, stage: place.stage, ...named(place, declared, views), listSections: place.listSections === true, sections }];
  });
}

export interface ActivePlace {
  group: NavGroup | undefined;
  place: Place | undefined;
  section: PlaceSection | undefined;
  view: PlaceView | undefined;
}

/** Which view a path (and its `?tab=`) is on, as a `NAV_PLACES` id. */
function activeViewId(group: NavGroup, pathname: string, tab: string): string {
  const owns = (candidate: NavTab) => candidate.activePaths?.some((path) => pathname === path || pathname.startsWith(`${path}/`)) === true;
  if (group.tabKind === 'query') return viewId(group, group.tabs?.find((candidate) => (tab ? candidate.id === tab : owns(candidate))));
  const routeTab = activeRouteTabId(group, pathname);
  return viewId(group, group.tabs?.find((candidate) => candidate.id === routeTab));
}

/** The place, section and view on screen; none over the whole World, which holds them all. `tab` is the URL's `?tab=`, '' without one. */
export function findActivePlace(pathname: string, tab: string, groups: readonly NavGroup[], places: readonly Place[]): ActivePlace {
  const group = isWorldRoute(pathname) ? undefined : findActiveGroup(pathname, groups);
  if (!group) return { group, place: undefined, section: undefined, view: undefined };
  // An unknown tab renders the group's default view, so the header says that one.
  for (const id of [activeViewId(group, pathname, tab), group.id]) {
    for (const place of places) {
      for (const section of place.sections) {
        const view = section.views.find((candidate) => candidate.id === id);
        if (view) return { group, place, section, view };
      }
    }
  }
  return { group, place: undefined, section: undefined, view: undefined };
}

/** One row of the rail: a place, or one section of a place that lists its sections. */
export interface RailRow {
  id: string;
  placeId: string;
  sectionId?: string | undefined;
  labelKey: string;
  icon: string;
  views: PlaceView[];
}

export function railRows(places: readonly Place[], stage: Stage): RailRow[] {
  return places.filter((place) => place.stage === stage).flatMap((place) => {
    const shown = place.sections
      .map((section) => ({ ...section, views: section.views.filter((view) => !view.railHidden) }))
      .filter((section) => section.views.length > 0);
    if (!shown.length) return [];
    if (place.listSections) {
      return shown.map((section) => ({ id: `${place.id}.${section.id}`, placeId: place.id, sectionId: section.id, labelKey: section.labelKey, icon: section.icon, views: section.views }));
    }
    return [{ id: place.id, placeId: place.id, labelKey: place.labelKey, icon: place.icon, views: shown.flatMap((section) => section.views) }];
  });
}

/** Idea's rows after its sessions, which the menu and the town on the ground list as `IDEA_ROWS`. */
export const besideSessions = (rows: readonly RailRow[]): RailRow[] => rows.filter((row) => row.placeId !== 'sessions');

export const isActiveRow = (row: RailRow, active: ActivePlace): boolean =>
  row.placeId === active.place?.id && (row.sectionId === undefined || row.sectionId === active.section?.id);

/** The building the open page is of, as its town lists it: the place, or its section where the place lists those. */
export function buildingOf({ place, section }: Partial<Pick<ActivePlace, 'place' | 'section'>>): string | undefined {
  return place && (place.listSections && section ? `${place.id}.${section.id}` : place.id);
}

/** Where opening these views lands: the first this visitor can reach, else the first. */
export function firstReachable(views: readonly PlaceView[], reachable: (href: string) => boolean): PlaceView | undefined {
  return views.find((view) => reachable(view.href)) ?? views[0];
}

/** Where picking an area lands. */
export function stageTarget(places: readonly Place[], stage: Stage, reachable: (href: string) => boolean): PlaceView | undefined {
  return firstReachable(railRows(places, stage).flatMap((row) => row.views), reachable);
}

// My account is no place by name: its views stand under their section.
const HEADING_BY_VIEW: ReadonlyMap<string, string> = new Map(
  NAV_PLACES.flatMap((place) => place.sections.flatMap((section) =>
    section.views.map((view) => [view, place.stage === 'admin' ? section.labelKey : place.labelKey] as const))),
);

/** The name of the place a view is listed under (the palette's heading); the group's own name for an unplaced one. */
export function placeLabelKeyOf(group: NavGroup, tab?: NavTab): string {
  return HEADING_BY_VIEW.get(viewId(group, tab)) ?? group.labelKey;
}

const ACCOUNT_SECTIONS: readonly PlaceSection[] = resolvePlaces(NAV_GROUPS, true).find((place) => place.id === 'account')?.sections ?? [];

/** An Account section the account menu opens (Settings, Admin): the rail does not list these. */
export function accountSection(id: 'settings' | 'admin'): PlaceSection | undefined {
  return ACCOUNT_SECTIONS.find((section) => section.id === id);
}
