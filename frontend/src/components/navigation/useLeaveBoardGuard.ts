import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useConfirm } from '@/components/ConfirmProvider';

/**
 * THE question before something a person does ends work in progress: an agent's run, or a turn of Brain. Everything that can end
 * one asks it: closing a session, switching workspace, starting another app in the runtime an agent works in. Going to another
 * page ends nothing, because the stage keeps every opened board mounted, so no link asks.
 *
 * `stops` says whether it would end any; then the person is asked, otherwise the answer is yes at once.
 */
export function useLeaveBoardGuard(): (stops: boolean) => Promise<boolean> {
  const t = useTranslations('sessions.stopWork');
  const confirm = useConfirm();
  return useCallback(
    async (stops) => !stops || confirm({ title: t('title'), message: t('message'), confirmLabel: t('confirm') }),
    [confirm, t],
  );
}
