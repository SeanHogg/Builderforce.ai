// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import type { ReactNode } from 'react';
import type { CanvasPhase } from '@/lib/canvasPhases';
import { StudioAppCard } from './StudioAppCard';
import styles from './StudioHome.module.css';

export interface StudioCard {
  key: string;
  href: string;
  title: string;
  /** ISO time it last changed, or null. */
  updatedAt: string | null;
  /** The board is held on this device, so it opens with no network. */
  availableOffline?: boolean;
  /** The app's arc stage (derived, see `useStudioApps`); absent for a durable Studio project. */
  stage?: CanvasPhase;
}

/** How many cards a list shows. */
const SHOWN = 12;

/** Newest first, the first {@link SHOWN} — the order and the cap every Studio list uses. */
export function newestStudioCards(cards: readonly StudioCard[]): StudioCard[] {
  return [...cards].sort((a, b) => Date.parse(b.updatedAt ?? '') - Date.parse(a.updatedAt ?? '')).slice(0, SHOWN);
}

/**
 * A titled grid of things to open on the Studio home — the apps started here and the
 * durable Studio projects read as the same kind of card (`StudioAppCard`), so the two lists
 * cannot drift apart in markup or spacing. Presentational: the caller owns the data and decides
 * whether there is a list at all (an empty list renders nothing, unless the caller gives
 * `emptyText` because a filter, not the data, emptied it). The list owns its order and its
 * length ({@link newestStudioCards}), so a caller hands over cards unsorted. `showCount` draws the number of cards
 * RENDERED beside the title (the same list the grid maps, so the badge can never disagree with it); `action` sits at the end of the header.
 */
export function StudioCardList({ id, title, cards, action, showCount = false, emptyText }: { id: string; title: string; cards: readonly StudioCard[]; action?: ReactNode; showCount?: boolean; emptyText?: string }) {
  if (cards.length === 0 && !emptyText) return null;
  const shown = newestStudioCards(cards);
  return (
    <section aria-labelledby={id} className={styles.section}>
      <div className={styles.header}>
        <h2 id={id} className="ui-text-card-title">{title}</h2>
        {showCount && <span className={styles.count}>{shown.length}</span>}
        {action && <div className={styles.headerEnd}>{action}</div>}
      </div>
      {shown.length === 0
        ? <p className={styles.empty}>{emptyText}</p>
        : <ul className={styles.grid}>
          {shown.map((card) => <li key={card.key}><StudioAppCard card={card} /></li>)}
        </ul>}
    </section>
  );
}
