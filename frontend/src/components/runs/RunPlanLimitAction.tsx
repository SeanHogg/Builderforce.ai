'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { planLimitCodeOfMessage } from '@builderforce/spend-contract';
import { Button } from '@/components/ui/Button';
import { PlanLimitError } from '@/lib/planLimitError';
import { openPlanLimitWall } from '@/lib/planLimitWallStore';

/**
 * A failed run's way back to THE plan-limit wall. A run can be refused after it was accepted (its
 * container minutes ran out between dispatch and prep); the runner records that as the failure message
 * `<code>: <reason>`. When the message carries a plan-limit code this renders one button that opens the
 * same wall a 402 would have opened (Buy credits, Upgrade); otherwise it renders nothing.
 */
export function RunPlanLimitAction({ message }: { message: string | null | undefined }) {
  const t = useTranslations('runPlanLimit');
  const error = useMemo(() => {
    const code = planLimitCodeOfMessage(message);
    return code ? new PlanLimitError({ error: message ?? code, code, actions: ['buy_credits', 'upgrade'] }) : null;
  }, [message]);
  if (!error) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
      <span style={{ fontSize: 12, color: 'var(--text-secondary)', minWidth: 0, overflowWrap: 'anywhere' }}>{t('hint')}</span>
      <Button size="sm" variant="secondary" onClick={() => openPlanLimitWall(error)}>{t('action')}</Button>
    </div>
  );
}
