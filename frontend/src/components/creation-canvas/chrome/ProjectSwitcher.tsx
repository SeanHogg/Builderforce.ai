// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useNewCanvas } from '@/components/navigation/useNewCanvas';
import { useRecentBoards } from '@/components/navigation/useRecentBoards';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import { StudioPopover } from './StudioPopover';
import styles from '../styles/studioHeader.module.css';

export interface ProjectSwitcherProps {
  title: string;
  currentId: string;
}

/** How many boards the menu lists; the library holds the rest. */
const SWITCHER_LIMIT = 8;

/** Mounted only while the menu is open, so nothing is fetched until somebody asks. */
function SwitcherList({ currentId, close }: { currentId: string; close: () => void }) {
  const t = useTranslations('creationCanvas.studioHeader');
  const projectId = useOptionalProjectScope()?.currentProjectId ?? null;
  const { entries, loading, failed } = useRecentBoards(projectId);
  const { newCanvas } = useNewCanvas(close);
  const shown = entries.slice(0, SWITCHER_LIMIT);
  return <div className={styles.switcherList}>
    <strong>{t('yourApps')}</strong>
    {failed && <p role="alert">{t('loadFailed')}</p>}
    {!loading && !failed && shown.length === 0 && <p>{t('noApps')}</p>}
    {shown.map((entry) => <Link
      key={entry.id}
      href={`/create/${entry.id}`}
      className={styles.switcherRow}
      aria-current={entry.id === currentId ? 'page' : undefined}
      onClick={close}
    >{entry.title}</Link>)}
    <button type="button" className={styles.switcherRow} onClick={newCanvas}><Icon name="plus" size={14} />{t('newApp')}</button>
  </div>;
}

/** The session's name, as the way to another of your apps. */
export function ProjectSwitcher({ title, currentId }: ProjectSwitcherProps) {
  const t = useTranslations('creationCanvas.studioHeader');
  return <StudioPopover
    label={t('projectSwitcher', { title })}
    align="start"
    trigger={<><strong className={styles.title} aria-current="page">{title}</strong><Icon name="chevron-down" size={13} /></>}
  >
    {(close) => <SwitcherList currentId={currentId} close={close} />}
  </StudioPopover>;
}
