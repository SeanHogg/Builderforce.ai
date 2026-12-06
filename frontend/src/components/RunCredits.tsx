'use client';

import { useTranslations } from 'next-intl';
import { useMoneyFormat } from '@/lib/useMoneyFormat';

/**
 * What ONE run or chat turn cost, in AI credits (§2.1 "per-run cost is shown"). The number is the
 * API's `creditsCharged`, never computed here. Nothing renders for 0 or an absent value (a free
 * turn has nothing to say); an Auto turn says it was included rather than showing a zero.
 */
export function RunCredits({ credits, auto = false, style }: {
  credits?: number | null;
  /** The turn was served by Auto, which spends no credits. */
  auto?: boolean;
  style?: React.CSSProperties;
}) {
  const t = useTranslations('runCredits');
  const { formatCredits } = useMoneyFormat();
  if (auto) return <span style={style} data-run-credits="auto">{t('autoIncluded')}</span>;
  if (credits == null || !Number.isFinite(credits) || credits <= 0) return null;
  return <span style={style} data-run-credits="charged">{t('charged', { credits: formatCredits(credits) })}</span>;
}

/**
 * The credit ESTIMATE shown before an image or video starts. The backend supplies the number
 * (`credits` of `GET /llm/v1/media/estimate`); when it is absent the estimate is hidden — a price is never derived here.
 */
export function CreditEstimate({ credits, style }: { credits?: number | null; style?: React.CSSProperties }) {
  const t = useTranslations('runCredits');
  const { formatCredits } = useMoneyFormat();
  if (credits == null || !Number.isFinite(credits) || credits <= 0) return null;
  return <span style={style} data-credit-estimate>{t('estimate', { credits: formatCredits(credits) })}</span>;
}
