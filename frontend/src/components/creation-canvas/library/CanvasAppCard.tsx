// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import Link from 'next/link';
import type { CSSProperties } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import type { CanvasCard } from './CanvasCardList';
import styles from './CanvasLibraryHome.module.css';

/**
 * One card in the canvas library: thumbnail, name, the arc stage in its own hue (the same
 * `--stage-*` tokens the left rail's stage dot uses) and "edited <relative time>". A card
 * with no stage (a durable project) shows neither the chip nor a hue.
 */
export function CanvasAppCard({ card }: { card: CanvasCard }) {
  const fmt = useFormat();
  const format = useFormatter();
  const t = useTranslations('canvasLibrary.home');
  const tStage = useTranslations('nav.stage');
  const tLibrary = useTranslations('canvasLibrary');

  let edited: string | null = null;
  if (card.updatedAt) {
    try {
      edited = format.relativeTime(new Date(card.updatedAt), new Date());
    } catch {
      edited = fmt.dateTime(card.updatedAt);
    }
  }
  const hue = card.stage ? ({ '--stage': `var(--stage-${card.stage})` } as CSSProperties) : undefined;

  return (
    <Link href={card.href} className={styles.card} style={hue}>
      <span className={styles.thumb} aria-hidden="true">
        <span className={styles.initial}>{Array.from(card.title.trim())[0]?.toUpperCase() ?? ''}</span>
      </span>
      <span className={styles.meta}>
        <span className={styles.name}>{card.title}</span>
        <span className={styles.sub}>
          {card.stage && <span className={styles.chip}>{tStage(card.stage)}</span>}
          {edited && <span>{t('edited', { when: edited })}</span>}
          {card.availableOffline && <span className={styles.offline}>{tLibrary('availableOffline')}</span>}
        </span>
      </span>
    </Link>
  );
}
