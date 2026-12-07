'use client';

import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { formatUsdSpend } from '@/lib/formatSpend';
import { RunCredits } from '@/components/RunCredits';
import { RunCostBreakdownButton } from './RunCostBreakdownButton';

const SPEND_STYLE = { color: 'var(--text-primary)', fontWeight: 600 } as const;

/**
 * What one run cost, as the model tab shows it: the estimated spend (with its token and request
 * tooltip), the AI credits the API charged, and the breakdown drawer button. Each part renders
 * nothing when the run has nothing to say about it.
 */
export function RunSpendSummary({ cost, executionId }: {
  cost: { requests: number; totalTokens: number; estimatedCostUsd: number; creditsCharged?: number } | null;
  executionId?: number;
}) {
  const t = useTranslations('agentExecution');
  const fmt = useFormat();
  return (
    <>
      {cost && cost.requests > 0 && (
        <span
          style={SPEND_STYLE}
          title={t('runSpendTooltip', { tokens: fmt.number(cost.totalTokens), requests: cost.requests })}
        >
          {t('spentOnRun', { amount: formatUsdSpend(cost.estimatedCostUsd) })}
        </span>
      )}
      <RunCredits credits={cost?.creditsCharged} style={SPEND_STYLE} />
      {executionId !== undefined && <RunCostBreakdownButton executionId={executionId} />}
    </>
  );
}
