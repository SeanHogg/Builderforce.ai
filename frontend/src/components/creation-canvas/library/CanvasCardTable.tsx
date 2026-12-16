// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import type { CanvasCard, CanvasCardActions } from './CanvasCardList';
import { stageHue, useEditedLabel } from './CanvasAppCard';
import styles from './CanvasLibraryHome.module.css';

/**
 * The List view of a canvas library list: the same cards `CanvasAppCard` draws, one row each —
 * name (and folder), stage, when it was edited, whether it is saved, and its actions.
 */
export function CanvasCardTable({ cards, renderActions }: { cards: readonly CanvasCard[]; renderActions?: CanvasCardActions }) {
  const t = useTranslations('canvasLibrary.home');
  const rows = cards.map((card) => ({ card, actions: renderActions?.(card) }));
  const showActions = rows.some((row) => row.actions != null);
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{t('columnName')}</th>
            <th scope="col">{t('columnStage')}</th>
            <th scope="col">{t('columnEdited')}</th>
            <th scope="col">{t('columnStatus')}</th>
            {showActions && <th scope="col" className={styles.actionsCell}>{t('columnActions')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ card, actions }) => <CanvasCardRow key={card.key} card={card} actions={actions} showActions={showActions} />)}
        </tbody>
      </table>
    </div>
  );
}

function CanvasCardRow({ card, actions, showActions }: { card: CanvasCard; actions: ReactNode; showActions: boolean }) {
  const t = useTranslations('canvasLibrary.home');
  const tStage = useTranslations('nav.stage');
  const tLibrary = useTranslations('canvasLibrary');
  const edited = useEditedLabel(card.updatedAt);
  return (
    <tr style={stageHue(card)}>
      <td>
        <Link href={card.href} className={styles.name}>{card.title}</Link>
        {card.folder && <div className={`${styles.sub} ${styles.folder}`}><Icon name="folder" size={12} />{card.folder}</div>}
      </td>
      <td>{card.stage && <span className={styles.chip}>{tStage(card.stage)}</span>}</td>
      <td className={styles.cellMuted}>{edited && t('edited', { when: edited })}</td>
      <td className={styles.cellMuted}>
        {card.pendingSave
          ? <span className={styles.pending}>{tLibrary('pendingBadge')}</span>
          : card.availableOffline && <span className={styles.offline}>{tLibrary('availableOffline')}</span>}
      </td>
      {showActions && <td className={styles.actionsCell}>{actions}</td>}
    </tr>
  );
}
