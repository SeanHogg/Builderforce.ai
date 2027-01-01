// No 'use client' directive: rendered only inside the `CreationCanvas` and World page client boundaries.
import { useContext, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { BoardHeaderAttention } from '@/components/shell/BoardHeaderSlot';
import { StudioPopover } from './StudioPopover';
import styles from '../styles/sessionHeader.module.css';

/**
 * The header's People button, on a board and over the whole World. The shell's workspace controls stand behind it, so while one of
 * them has something to say the button wears a dot, and says so in its name.
 */
export function PeoplePopover({ label, trigger, children }: { label: string; trigger: ReactNode; children: () => ReactNode }) {
  const t = useTranslations('creationCanvas.studioHeader');
  const attention = useContext(BoardHeaderAttention);
  return <StudioPopover
    label={attention ? t('peopleAttention', { people: label }) : label}
    trigger={<>{trigger}{attention && <span className={styles.peopleDot} data-testid="people-attention" aria-hidden="true" />}</>}
  >{children}</StudioPopover>;
}
