import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { useCanvasSessionControls, useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSaveDraftSession } from '../hooks/useSaveDraftSession';
import styles from './sessionAgents.module.css';

/** Save this draft so agents can work in it: at once for somebody signed in, through the account prompt for a guest. */
export function DraftSessionSave() {
  const t = useTranslations('sessionAgents.draft');
  const { requireAccount } = useCanvasSessionFacts();
  const { hasAccount, claimingDraft, setClaimingDraft } = useCanvasSessionControls();
  const save = useSaveDraftSession(setClaimingDraft);
  const [failure, setFailure] = useState<string | null>(null);
  const saveNow = async () => {
    setFailure(null);
    setFailure(await save('agents'));
  };
  return (
    <>
      <Button
        variant="primary" size="lg" block className={styles.next} data-testid="session-agents-save-draft" loading={claimingDraft}
        onClick={() => { if (hasAccount) void saveNow(); else requireAccount('agents', t('gateTitle'), t('gateBody')); }}
      >
        {t(claimingDraft ? 'saving' : 'save')}
      </Button>
      {failure && <p role="alert" className={styles.bad}>{failure}</p>}
    </>
  );
}
