// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';
import { useFormatter, useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import type { CanvasCard } from './CanvasCardList';
import styles from './CanvasLibraryHome.module.css';

/**
 * One card in the canvas library: thumbnail, name, the arc stage in its own hue (the same
 * `--stage-*` tokens the left rail's stage dot uses) and "edited <relative time>". A card
 * with no stage (a durable project) shows neither the chip nor a hue. `actions` sit in a footer at the
 * base of the card, OUTSIDE the link (a link cannot hold buttons), so using one never opens the board.
 */
export function CanvasAppCard({ card, actions }: { card: CanvasCard; actions?: ReactNode }) {
  const t = useTranslations('canvasLibrary.home');
  const tStage = useTranslations('nav.stage');
  const tLibrary = useTranslations('canvasLibrary');
  const edited = useEditedLabel(card.updatedAt);

  return (
    <div className={styles.card} style={stageHue(card)}>
      <Link href={card.href} className={styles.cardLink}>
        <span className={styles.thumb} aria-hidden="true">
          <span className={styles.initial}>{Array.from(card.title.trim())[0]?.toUpperCase() ?? ''}</span>
        </span>
        <span className={styles.meta}>
          <span className={styles.name}>{card.title}</span>
          <span className={styles.sub}>
            {card.stage && <span className={styles.chip}>{tStage(card.stage)}</span>}
            {edited && <span>{t('edited', { when: edited })}</span>}
            {card.availableOffline && <span className={styles.offline}>{tLibrary('availableOffline')}</span>}
            {card.pendingSave && <span className={styles.pending}>{tLibrary('pendingBadge')}</span>}
            {card.folder && <span className={styles.folder}><Icon name="folder" size={12} />{card.folder}</span>}
          </span>
        </span>
      </Link>
      {actions && <div className={styles.cardActions}>{actions}</div>}
    </div>
  );
}

/** The card's arc-stage hue (the rail's `--stage-*` tokens); none for a card with no stage. */
export function stageHue(card: CanvasCard): CSSProperties | undefined {
  return card.stage ? ({ '--stage': `var(--stage-${card.stage})` } as CSSProperties) : undefined;
}

/** "<relative time>" a board was last edited — the card and the table row read the same label. */
export function useEditedLabel(updatedAt: string | null): string | null {
  const fmt = useFormat();
  const format = useFormatter();
  if (!updatedAt) return null;
  try {
    return format.relativeTime(new Date(updatedAt), new Date());
  } catch {
    return fmt.dateTime(updatedAt);
  }
}
