import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { namesOf } from '@builderforce/creation-canvas-contract';
import { collectionsApi } from '@/lib/collectionsApi';
import { recordedFailure } from '@/lib/reportError';
import type { BulkResult } from '@/components/collection/collectionTypes';
import styles from './SessionEditorPanel.module.css';

/**
 * What the library says before sessions are merged, as the World does: who will not see the merged session, and what is not merged.
 * Asked of the workspace each time, since a list of sessions does not know who is in them.
 */
export function SessionMergeNote({ targetId, sourceIds }: { targetId: string; sourceIds: readonly string[] }) {
  const t = useTranslations('agentWorldShell');
  const asked = [targetId, ...sourceIds].join(' ');
  /** `leftOut` null: it could not be read. */
  const [answer, setAnswer] = useState<{ asked: string; leftOut: NonNullable<BulkResult['leftOut']> | null }>();
  useEffect(() => {
    let current = true;
    const ids = asked.split(' ');
    void collectionsApi.bulk('creation-session', { action: 'merge', ids, targetId: ids[0]!, dryRun: true })
      .then(({ leftOut }) => leftOut ?? [], recordedFailure('Reading who is in sessions before a merge', null))
      .then((leftOut) => { if (current) setAnswer({ asked, leftOut }); });
    return () => { current = false; };
  }, [asked]);

  const leftOut = answer?.asked === asked ? answer.leftOut : undefined;
  const names = leftOut ? namesOf(leftOut) : '';
  return (
    <div data-testid="session-merge-note">
      {leftOut === undefined && <p className={styles.description}>{t('sessionReading')}</p>}
      {leftOut === null && <p className={styles.error} role="alert">{t('sessionUnread')}</p>}
      {leftOut && leftOut.length > 0 && (
        <p className={styles.description}>{names ? t('sessionMergeLeftOut', { n: leftOut.length, names }) : t('sessionMergeLeftOutCount', { n: leftOut.length })}</p>
      )}
      <p className={styles.description}>{t('sessionMergeStaysBehind')}</p>
    </div>
  );
}
