import { useTranslations } from 'next-intl';
import { CanvasCardList } from '@/components/creation-canvas/library/CanvasCardList';
import { useDeviceBoards } from '@/components/creation-canvas/library/useDeviceBoardCards';
import { useCreationLibraryView } from '@/components/creation-sessions/libraryViewPreference';
import { mayPushBoards } from '@/lib/localFirst/syncPushRole';
import { useLocalDraftActions } from './useLocalDraftActions';
import styles from '@/components/creation-canvas/library/CanvasLibraryHome.module.css';

/**
 * Account-less boards still held in this browser, surfaced in the workspace library.
 *
 * The shell-level <ResumeWorkBridge> claims these automatically once a tenant
 * exists, so in the ordinary flow this renders nothing. It exists for the case
 * the bridge cannot cover: a claim that failed (offline, session quota reached)
 * would otherwise leave real work sitting on this device with no surface
 * admitting it is there. For a role that may not save boards (a viewer), opening the board would not
 * save it, so the notice names the role. Self-gating — no pending drafts, no notice. Without a
 * workspace these boards are listed (once) by "On this device" instead.
 */
export function PendingDraftsNotice() {
  const t = useTranslations('canvasLibrary');
  const { cards, pending, refresh, failed } = useDeviceBoards('pending');
  const [view] = useCreationLibraryView();
  const actionsFor = useLocalDraftActions(pending, refresh);
  if (failed) return <p role="alert" className={styles.error}>{t('boardsFailed')}</p>;
  if (cards.length === 0) return null;

  return (
    <>
      <p className={styles.notice}>{mayPushBoards() ? t('pendingHint') : t('pendingNeedsRole')}</p>
      <CanvasCardList
        paginate
        id="pending-drafts-title"
        title={t('pendingTitle')}
        cards={cards}
        view={view}
        renderActions={(card) => actionsFor(card.key)}
      />
    </>
  );
}
