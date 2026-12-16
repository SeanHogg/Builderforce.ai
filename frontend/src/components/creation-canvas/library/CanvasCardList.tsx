// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useMemo, useState, type ReactNode } from 'react';
import { Pagination } from '@/components/Pagination';
import type { CanvasPhase } from '@/lib/canvasPhases';
import type { CreationLibraryView } from '@/components/creation-sessions/libraryViewPreference';
import { CanvasAppCard } from './CanvasAppCard';
import { CanvasCardTable } from './CanvasCardTable';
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
  /** Held only in this browser — never saved to a workspace. */
  pendingSave?: boolean;
  /** The folder the board was filed in, if any. */
  folder?: string | null;
}

/** The actions drawn at the base of a card (or the end of a table row); null for none. */
export type CanvasCardActions = (card: CanvasCard) => ReactNode;

/** How many cards a list shows. */
const SHOWN = 12;

/** One page, newest first. Recent projects only show the first page. */
export function newestCanvasCards(cards: readonly CanvasCard[], page = 1): CanvasCard[] {
  return [...cards].sort((a, b) => Date.parse(b.updatedAt ?? '') - Date.parse(a.updatedAt ?? '')).slice((page - 1) * SHOWN, page * SHOWN);
}

/**
 * A titled grid of things to open in the canvas library — the apps held on this device and the
 * durable projects read as the same kind of card (`CanvasAppCard`), so the two lists cannot drift
 * apart in markup or spacing. Presentational: the caller owns the data and decides whether there is
 * a list at all (an empty list renders nothing, unless the caller gives `emptyText` because a
 * filter, not the data, emptied it). The list owns its order and its length
 * ({@link newestCanvasCards}), so a caller hands over cards unsorted. `showCount` draws the number of
 * cards RENDERED beside the title (the same list the grid maps, so the badge can never disagree with
 * it); `action` sits at the end of the header. `view` picks the card gallery or the table (List) —
 * the same cards either way — and `renderActions` draws each card's actions at its base.
 */
export function CanvasCardList({ id, title, cards, action, showCount = false, emptyText, view = 'card', renderActions, paginate = false }: { id: string; title: string; cards: readonly CanvasCard[]; action?: ReactNode; showCount?: boolean; emptyText?: string; view?: CreationLibraryView; renderActions?: CanvasCardActions; paginate?: boolean }) {
  const [page, setPage] = useState(1);
  const pageCount = Math.ceil(cards.length / SHOWN);
  const current = paginate ? Math.max(1, Math.min(page, pageCount)) : 1;
  const shown = useMemo(() => newestCanvasCards(cards, current), [cards, current]);
  if (cards.length === 0 && !emptyText) return null;
  return (
    <section aria-labelledby={id} className={styles.section}>
      <div className={styles.header}>
        <h2 id={id} className="ui-text-card-title">{title}</h2>
        {showCount && <span className={styles.count}>{shown.length}</span>}
        {action && <div className={styles.headerEnd}>{action}</div>}
      </div>
      {shown.length === 0 && <p className={styles.empty}>{emptyText}</p>}
      {shown.length > 0 && view === 'table' && <CanvasCardTable cards={shown} renderActions={renderActions} />}
      {shown.length > 0 && view === 'card' && (
        <ul className={styles.grid}>
          {shown.map((card) => <li key={card.key}><CanvasAppCard card={card} actions={renderActions?.(card)} /></li>)}
        </ul>
      )}
      {paginate && <Pagination page={current} pageCount={pageCount} onChange={setPage} compact />}
    </section>
  );
}
