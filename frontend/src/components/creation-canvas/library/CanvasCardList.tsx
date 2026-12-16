// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import type { ReactNode } from 'react';
import type { CanvasPhase } from '@/lib/canvasPhases';
import { CanvasAppCard } from './CanvasAppCard';
import styles from './CanvasLibraryHome.module.css';

export interface CanvasCard {
  key: string;
  href: string;
  title: string;
  /** ISO time it last changed, or null. */
  updatedAt: string | null;
  /** The board is held on this device, so it opens with no network. */
  availableOffline?: boolean;
  /** The board's arc stage (derived, see `useDeviceBoardCards`); absent for a durable project. */
  stage?: CanvasPhase;
}

/** How many cards a list shows. */
const SHOWN = 12;

/** Newest first, the first {@link SHOWN} — the order and the cap every library card list uses. */
export function newestCanvasCards(cards: readonly CanvasCard[]): CanvasCard[] {
  return [...cards].sort((a, b) => Date.parse(b.updatedAt ?? '') - Date.parse(a.updatedAt ?? '')).slice(0, SHOWN);
}

/**
 * A titled grid of things to open in the canvas library — the apps held on this device and the
 * durable projects read as the same kind of card (`CanvasAppCard`), so the two lists cannot drift
 * apart in markup or spacing. Presentational: the caller owns the data and decides whether there is
 * a list at all (an empty list renders nothing, unless the caller gives `emptyText` because a
 * filter, not the data, emptied it). The list owns its order and its length
 * ({@link newestCanvasCards}), so a caller hands over cards unsorted. `showCount` draws the number of
 * cards RENDERED beside the title (the same list the grid maps, so the badge can never disagree with
 * it); `action` sits at the end of the header.
 */
export function CanvasCardList({ id, title, cards, action, showCount = false, emptyText }: { id: string; title: string; cards: readonly CanvasCard[]; action?: ReactNode; showCount?: boolean; emptyText?: string }) {
  if (cards.length === 0 && !emptyText) return null;
  const shown = newestCanvasCards(cards);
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
          {shown.map((card) => <li key={card.key}><CanvasAppCard card={card} /></li>)}
        </ul>}
    </section>
  );
}
