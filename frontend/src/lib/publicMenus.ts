/**
 * The columns of the public Product and Learn menus, projected from `publicDestinations` once. The site's header draws them as
 * mega-menus and a phone's drawer (`MarketingHeader`); the Help menu draws them over the World, which has no site header (`HelpMenu`).
 */
import { LEARN_COLUMNS, PRODUCT_STAGES, columnOf, destTaglineKey, destTitleKey, productFacesFor } from './publicDestinations';
import type { SeatOrPlatform } from './seats';

/** One row: title, one line of what it is for, and the owning seat's hue on the marker, so the menu, the features card and the
 *  roster chip agree about who is behind the domain. */
export interface PublicMenuRow {
  id: string;
  href: string;
  icon: string;
  seat: SeatOrPlatform;
  /** Full-path i18n keys: a row's copy lives in one of three namespaces and the renderer must not need to know which. */
  titleKey: string;
  taglineKey: string;
}

export interface PublicMenuColumn {
  key: string;
  /** Full-path i18n key. */
  headingKey: string;
  stageVar: string;
  rows: PublicMenuRow[];
}

/** The Product menu: the RAIL, stage by stage. Same rows, same names, same order as the left panel. */
export function productColumns(): PublicMenuColumn[] {
  return PRODUCT_STAGES.map((stage) => ({
    key: stage,
    headingKey: `nav.stage.${stage}`,
    stageVar: `--stage-${stage}`,
    rows: productFacesFor(stage).map((face) => ({
      id: face.group.id,
      href: face.href,
      icon: face.group.icon,
      seat: face.group.seat,
      titleKey: `nav.${face.titleKey}`,
      taglineKey: face.taglineKey,
    })),
  }));
}

/** The Learn menu: the public pages that are not the product itself. */
export function learnColumns(): PublicMenuColumn[] {
  return LEARN_COLUMNS.map((column) => ({
    key: column,
    headingKey: `marketingNav.column.${column}`,
    stageVar: `--stage-${column}`,
    rows: columnOf(column).map((entry) => ({
      id: entry.id,
      href: entry.marketingHref,
      icon: entry.icon,
      seat: entry.seat,
      titleKey: destTitleKey(entry),
      taglineKey: destTaglineKey(entry),
    })),
  }));
}
