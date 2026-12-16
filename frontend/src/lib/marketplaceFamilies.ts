/**
 * The marketplace families (PRD 21 §11.5).
 *
 * Before this the storefront had eight tabs — `all · personas · skills ·
 * workforce · talent · models · gigs · publish` — which mixed *what is being
 * sold* with *who is selling it* with *a verb*. Adding companies as a ninth is
 * how that list reaches fifteen.
 *
 * Four families (plus the All view over them), and ONE derivation for each family's label, its publish call
 * to action and the FLOW that action runs. Four buttons written by hand drift
 * from the filter above them within a release; `FAMILIES[active].publishKey`
 * cannot. The `flow` matters as much as the label — **"Publish a company" runs
 * the claim-and-verify flow, not a listing form**, because a company you do not
 * own is not yours to list.
 *
 * There is deliberately no `/agents` destination: an agent is a *listing* whose
 * purchase writes a roster row, so the catalogue and the footer are the same
 * rows at two rungs and cannot drift apart. Agents split OUT of Talent rather
 * than nesting inside it because, although a person and an agent are the same
 * kind of participant to a session, they are not the same kind of listing —
 * one has availability and a rate, the other a price and a seat, and one
 * publish form serving both is where the honest flow dies.
 *
 * A note on the fourth name: it was drafted as "Things", which fails the CTA
 * test — no product ships a button reading *Publish a thing*. **A family name
 * that cannot complete "Publish a ___" is not a family name.** That is also why
 * Talent's CTA is "Publish a listing" rather than the ungrammatical alternative.
 */

import { CANVAS_NEW_ROUTE } from '@/lib/canvas/canvasHost';
import { LISTING_KIND_IDS, MARKETPLACE_LISTING_KINDS } from '@builderforce/creation-canvas-contract';

/** The kinds the existing marketplace sections already render, keyed by family. */
export type FamilyId = 'all' | 'talent' | 'company' | 'agent' | 'asset';

export interface MarketplaceFamily {
  id: FamilyId;
  /** i18n key under `marketplace.family`. */
  labelKey: string;
  /** i18n key for the publish CTA — derived, never written per tab. */
  publishKey: string;
  /**
   * What the CTA actually does. `claim` is not a listing form: it verifies
   * ownership of a business before anything is published.
   */
  flow: 'overview' | 'listing' | 'claim' | 'agent' | 'asset';
  /** The seat hue this family is tinted with, from `lib/seats.ts`. */
  hueVar: string;
  /** Sub-filters inside the family. The first is the default. */
  kinds: string[];
  /** i18n key for the one-line explanation under the grid. */
  noteKey: string;
}

/**
 * Which kind chip a CANVAS-PUBLISHED creation files under, when it is not simply
 * its own chip.
 *
 * `MARKETPLACE_LISTING_KINDS` already declares the family each sellable kind
 * belongs to, so the asset kinds (game, app, course, …) become chips verbatim.
 * The one `agent` kind is the exception: an agent somebody built and published
 * IS a community agent, and a chip labelled "Agent" sitting inside the Agents
 * family would only repeat the family's own name. It rides Community instead,
 * so that one grid shows both the registry's agents and the canvas's.
 */
const CREATION_CHIP: Record<string, string> = { agent: 'community' };

/** The chip a creation kind renders under. */
const chipFor = (kindId: string) => CREATION_CHIP[kindId] ?? kindId;

/**
 * A family's kind chips: the ones its own sections have always rendered, plus
 * the sellable canvas kinds the listing registry files under it.
 *
 * Read from the registry rather than restated, because a second hand-written
 * list of kinds is exactly how the storefront ended up with TWO kind filters —
 * one governing the canvas feed and one governing everything else — and a
 * visitor picking "Course" watching the agents below ignore them.
 */
function familyKinds(family: FamilyId, own: readonly string[]): string[] {
  return Array.from(new Set([
    ...own,
    ...MARKETPLACE_LISTING_KINDS.filter((spec) => spec.family === family).map((spec) => chipFor(spec.id)),
  ]));
}

/**
 * The creation listing kind a given (family, kind) chip filters the canvas feed
 * by, or null when the chip is not a creations view at all.
 *
 * ONE derivation, so the chip a person presses and the `kind` the browse call
 * sends cannot disagree.
 */
export function creationKindForChip(family: FamilyId, kind: string): string | null {
  return MARKETPLACE_LISTING_KINDS
    .find((spec) => spec.family === family && chipFor(spec.id) === kind)?.id ?? null;
}

/**
 * The catalogue key a kind chip's label comes from.
 *
 * A canvas kind is named by the listing vocabulary that DEFINES it, and every
 * other kind by the family bar's own copy. One derivation rather than two,
 * because the alternative is the same twelve labels living in two namespaces —
 * and a kind renamed in one of them keeping its old name in the other. The
 * message test asserts against this function, so a chip can never render a key
 * the catalogs do not carry.
 */
export function kindLabelKey(kind: string): string {
  return LISTING_KIND_IDS.includes(kind)
    ? `marketplaceCreations.kind.${kind}`
    : `marketplace.family.kind.${kind}`;
}

/**
 * WHAT THE PUBLISH BUTTON DOES, for the chip that is active.
 *
 * The families declare a `flow`, but the storefront only ever implemented two
 * of its values: `claim` was inert and EVERY other chip opened the skill form —
 * so "Publish an asset" under Personas offered a slug/version/repo form that
 * does not describe a persona, and under the canvas kinds it offered a form for
 * something that is only ever published from the board that made it.
 *
 * A thing is published where it is authored. That is the rule this table
 * encodes, one row per chip that has somewhere else to be, so a chip cannot
 * advertise a publish path it does not have.
 */
export type PublishAction =
  | { via: 'form' }
  | { via: 'route'; href: string; requiresAuth: boolean }
  | { via: 'disabled' };

/** Chips whose thing is authored on a page of its own. */
const PUBLISH_ROUTE: Record<string, { href: string; requiresAuth: boolean }> = {
  // A freelancer is not "published" — they OPT IN, and the opt-in
  // (`users.available_for_hire`) lives on their own profile. The skill form's
  // slug/version/repo fields describe nothing about a person.
  'talent:person': { href: '/freelancer/profile', requiresAuth: true },
  // An advisor is a bookable person, and becoming bookable is done on the same
  // profile that owns the for-hire opt-in — there is no separate "publish an
  // advisor" form, so the chip points at the profile rather than the skill form.
  'talent:advisor': { href: '/freelancer/profile', requiresAuth: true },
  // A startup is listed from the founder's own company — the Listing tab of the
  // investor panel, opened straight into its wizard. Not a form on the storefront,
  // because the listing is a FACET of a company the workspace owns.
  'company:business': { href: '/investor?tab=listing&start=1', requiresAuth: true },
  // A gig is published FROM A TICKET (`POST /api/marketplace/publish` derives the
  // title, description and requirements from the work item), so there is no "post
  // a gig" form to point at and never was. The honest CTA is a board picker, and
  // that is what this route is — see `marketplace/publish-gig`.
  'talent:gig': { href: '/marketplace/publish-gig', requiresAuth: true },
  // A full-time role is a posting with the `fte` shape, published through the
  // SAME ticket-backed board picker — the posting-type control is on that form.
  'talent:job': { href: '/marketplace/publish-gig', requiresAuth: true },
  'asset:persona': { href: '/personas', requiresAuth: true },
  'asset:knowledge': { href: '/knowledge/new', requiresAuth: true },
  // A template is published from the gallery that owns it — the skill form's
  // slug/version/repo fields describe nothing about a guided setup.
  'asset:template': { href: '/templates', requiresAuth: true },
};

/** Chips nobody can publish into. The provider catalogue owns the model list;
 *  a person does not add a row to it, and a button saying they can is a lie. */
// Storefronts are the tenant's published SITES (`webSurface.ts`) and are not yet
// browsable as a marketplace kind — the chip stays visible and inert (PRD 21 §2.6
// rule 7), so the family says "not yet" rather than hiding what is coming.
const PUBLISH_CLOSED = new Set(['asset:model', 'company:storefront']);

export function publishActionFor(family: FamilyId, kind: string): PublishAction {
  if (FAMILIES[family].flow === 'claim') return { via: 'disabled' };
  // The All view sells nothing of its own, so its CTA is the one publish path
  // every family shares: build it on the canvas, which is open to guests.
  if (FAMILIES[family].flow === 'overview') return { via: 'route', href: CANVAS_NEW_ROUTE, requiresAuth: false };
  if (PUBLISH_CLOSED.has(`${family}:${kind}`)) return { via: 'disabled' };
  // A canvas creation is published from the board that made it. The canvas is
  // open to guests, so this is the one publish path with no sign-in gate.
  if (creationKindForChip(family, kind)) return { via: 'route', href: CANVAS_NEW_ROUTE, requiresAuth: false };
  const route = PUBLISH_ROUTE[`${family}:${kind}`];
  return route ? { via: 'route', ...route } : { via: 'form' };
}

export const FAMILIES: Record<FamilyId, MarketplaceFamily> = {
  // The All view: one strip per family, and what a bare `/marketplace` opens on.
  // It has no kinds — its "filter" is the families themselves — so the kind row
  // renders nothing and the kind resolves to ''.
  all: {
    id: 'all',
    labelKey: 'all',
    publishKey: 'publishAll',
    flow: 'overview',
    hueVar: '--seat-brain',
    kinds: [],
    noteKey: 'note.all',
  },
  talent: {
    id: 'talent',
    labelKey: 'talent',
    publishKey: 'publishTalent',
    flow: 'listing',
    hueVar: '--seat-manager',
    // `advisor` is NOT a fifth family and NOT a `MARKETPLACE_LISTING_KINDS` id —
    // it is a FILTER over the same person inventory: the subset of published
    // talent who are bookable (an active `booking_hosts.host_ref`). It sits
    // beside `person` rather than under it because a visitor looking to book an
    // hour and a visitor looking to hire a contractor are asking different
    // questions of the same rows, and one chip cannot answer both.
    // `job` is the find-work board narrowed to full-time roles (`fte`). Same
    // postings, same apply flow as `gig` — a separate chip because somebody
    // looking for a job and somebody looking for a contract are asking different
    // questions of the same rows, exactly as with `advisor` over `person`.
    kinds: ['person', 'advisor', 'gig', 'job'],
    noteKey: 'note.talent',
  },
  company: {
    id: 'company',
    labelKey: 'company',
    publishKey: 'publishCompany',
    // `listing`, not `claim`, since 2026-09-15: a founder LISTS the company they
    // run from the investor panel's Listing tab (PRD 19 B2). Claiming a company
    // somebody else registered remains the company graph's work and is not a
    // marketplace verb.
    flow: 'listing',
    hueVar: '--seat-cmo',
    kinds: ['business', 'storefront'],
    noteKey: 'note.company',
  },
  agent: {
    id: 'agent',
    labelKey: 'agent',
    publishKey: 'publishAgent',
    flow: 'agent',
    hueVar: '--seat-cfo',
    kinds: familyKinds('agent', ['builtin', 'community']),
    noteKey: 'note.agent',
  },
  asset: {
    id: 'asset',
    labelKey: 'asset',
    publishKey: 'publishAsset',
    flow: 'asset',
    hueVar: '--seat-ceo',
    // `template` leads the asset kinds: a template is the only asset that comes
    // with its own guided setup and produces something that keeps running, so
    // it is the one a visitor is most likely to be able to use on the day they
    // arrive. It is published from `/templates`, not from the skill form.
    kinds: familyKinds('asset', ['template', 'model', 'skill', 'persona', 'knowledge']),
    noteKey: 'note.asset',
  },
};

export const FAMILY_IDS = Object.keys(FAMILIES) as FamilyId[];

export function isFamilyId(value: string): value is FamilyId {
  return value in FAMILIES;
}

/**
 * The legacy `?category=` values, mapped onto (family, kind).
 *
 * Old links are everywhere — the freelancer nav, the tutorial CTAs, the blog,
 * saved bookmarks — and breaking them to rename a tab would be a poor trade. A
 * data table rather than a branch, so a fifth legacy value is a row.
 */
const LEGACY_CATEGORY: Record<string, { family: FamilyId; kind?: string }> = {
  all: { family: 'all' },
  talent: { family: 'talent', kind: 'person' },
  // The public advisors browse. `advisors` is an ALIAS onto the talent family's
  // advisor chip, not a family of its own: the inventory is the same person
  // rows narrowed to the bookable ones, and the profile behind every card is
  // the same `/talent/{userId}`. Without this row the unknown category fell
  // through `resolveFamily` to Agents, which is the wrong grid entirely.
  advisors: { family: 'talent', kind: 'advisor' },
  gigs: { family: 'talent', kind: 'gig' },
  jobs: { family: 'talent', kind: 'job' },
  workforce: { family: 'agent', kind: 'community' },
  agents: { family: 'agent', kind: 'community' },
  models: { family: 'asset', kind: 'model' },
  skills: { family: 'asset', kind: 'skill' },
  personas: { family: 'asset', kind: 'persona' },
  knowledge: { family: 'asset', kind: 'knowledge' },
  // `publish` was never a category — it is the verb, and it is a button now.
  publish: { family: 'talent' },
};

export function familyFromLegacyCategory(category: string | null): { family: FamilyId; kind?: string } | null {
  if (!category) return null;
  return LEGACY_CATEGORY[category] ?? null;
}

/** Resolve the active family + kind from the URL, tolerating both vocabularies. */
export function resolveFamily(familyParam: string | null, kindParam: string | null, categoryParam: string | null): {
  family: FamilyId;
  kind: string;
} {
  if (familyParam && isFamilyId(familyParam)) {
    const family = FAMILIES[familyParam];
    const kind = kindParam && family.kinds.includes(kindParam) ? kindParam : family.kinds[0] ?? '';
    return { family: familyParam, kind };
  }
  const legacy = familyFromLegacyCategory(categoryParam);
  if (legacy) {
    const family = FAMILIES[legacy.family];
    return { family: legacy.family, kind: legacy.kind ?? family.kinds[0] ?? '' };
  }
  return { family: 'all', kind: '' };
}
