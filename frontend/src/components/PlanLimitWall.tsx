'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { API_TOP_UP_PATH, isPlanLimitCode, type PlanLimitAction, type PlanLimitUnit } from '@builderforce/spend-contract';
import { Button } from '@/components/ui/Button';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { formatBytes } from '@builderforce/format-bytes';
import { fetchCreditPacks, startCreditPackCheckout } from '@/lib/creditPacks';
import { closePlanLimitWall, planAfter, planLimitWallSnapshot, subscribePlanLimitWall, type PlanLimitError } from '@/lib/planLimitError';
import { upgradeHref } from '@/lib/upgradeHref';
import { useFormat } from '@/i18n/useFormat';
import { usePlanName } from '@/lib/usePlanName';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import type { PrepaidPackDto } from '@/lib/prepaidPacks';

/** Where Manage storage leads (the data meter's own entry point); Top up API leads to the contract's `API_TOP_UP_PATH`. */
const MANAGE_STORAGE_HREF = '/settings/integrations';

/** The number of a refusal, in the unit its meter counts. */
function useRefusalFormatter(): (value: number | undefined, unit: PlanLimitUnit | undefined) => string {
  const fmt = useFormat();
  const { formatCents, formatCredits } = useMoneyFormat();
  return (value, unit) => {
    if (value == null || !Number.isFinite(value)) return '—';
    if (unit === 'credits') return formatCredits(value);
    if (unit === 'usd_cents') return formatCents(value);
    if (unit === 'bytes') return formatBytes(value);
    return fmt.number(value);
  };
}

/** Pick the credit pack to buy: one line per pack, straight into hosted checkout. */
function CreditPackPicker() {
  const t = useTranslations('planLimitWall');
  const { formatCents, formatCredits } = useMoneyFormat();
  const [packs, setPacks] = useState<PrepaidPackDto[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchCreditPacks().then(
      (list) => { if (!cancelled) setPacks(list); },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => { cancelled = true; };
  }, []);

  const buy = async (packId: string) => {
    setBusy(packId);
    setFailed(false);
    try {
      window.location.assign(await startCreditPackCheckout(packId));
    } catch {
      setFailed(true);
      setBusy(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} aria-live="polite">
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>{t('choosePack')}</div>
      {packs === null && !failed && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('loadingPacks')}</div>}
      {failed && <div role="alert" style={{ fontSize: 12, color: 'var(--error)' }}>{t('packsFailed')}</div>}
      {packs?.map((pack) => (
        <Button key={pack.id} variant="secondary" block loading={busy === pack.id} disabled={busy !== null} onClick={() => { void buy(pack.id); }}>
          {t('packLine', { credits: formatCredits(pack.units), price: formatCents(pack.amountCents) })}
        </Button>
      ))}
    </div>
  );
}

/**
 * THE plan-limit wall — one SlideOutPanel for every refused allowance (§7.1: every plan-limit
 * refusal is a 402 with a `code`). It is also the storage-cap wall: `storage_cap_reached` reads
 * as the same panel with Manage storage beside Upgrade, not a second component.
 *
 * Copy is `planLimitWall.<code>.title|body` with the numbers interpolated from the refusal;
 * buttons come from the refusal's `actions`. A refusal with no known code (a legacy 402) shows
 * the server's own sentence and the Upgrade button.
 */
export function PlanLimitWall({ error, onClose }: { error: PlanLimitError | null; onClose: () => void }) {
  const t = useTranslations('planLimitWall');
  const tCommon = useTranslations('common');
  const planName = usePlanName();
  const router = useRouter();
  const locale = useLocale();
  const formatValue = useRefusalFormatter();
  // The pack list is open for ONE refusal: a new refusal starts closed.
  const [packsFor, setPacksFor] = useState<PlanLimitError>();
  const packsOpen = error !== null && packsFor === error;

  const code = error && isPlanLimitCode(error.code) ? error.code : null;
  const plan = error ? planName(error.currentPlan ?? 'free') : '';
  const actions: readonly PlanLimitAction[] = error && error.actions.length > 0 ? error.actions : ['upgrade'];

  const title = code ? t(`${code}.title` as 'fallback.title') : t('fallback.title');
  const body = !error ? '' : code
    ? t(`${code}.body` as 'fallback.body', {
        plan,
        used: formatValue(error.used, error.unit),
        limit: formatValue(error.limit, error.unit),
        resetsAt: error.resetsAt ? new Date(error.resetsAt).toLocaleString(locale) : '—',
      })
    : error.message || t('fallback.body');

  const go = (href: string) => { closePlanLimitWall(); router.push(href); };
  const target = error?.requiredPlan ?? planAfter(error?.currentPlan);

  return (
    <SlideOutPanel open={error != null} onClose={onClose} title={title} width="sheet" widthStorageKey="plan-limit">
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, maxWidth: '100%' }}>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {t.rich('onPlan', { plan, strong: (chunks) => <strong style={{ color: 'var(--text-secondary)' }}>{chunks}</strong> })}
        </div>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: 'var(--text-secondary)' }}>{body}</p>

        {packsOpen && <CreditPackPicker />}

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="ghost" onClick={onClose}>{t('dismiss')}</Button>
          {actions.includes('manage_storage') && (
            <Button variant="secondary" onClick={() => go(MANAGE_STORAGE_HREF)}>{t('actions.manageStorage')}</Button>
          )}
          {actions.includes('top_up_api') && (
            <Button variant="secondary" onClick={() => go(API_TOP_UP_PATH)}>{t('actions.topUpApi')}</Button>
          )}
          {actions.includes('buy_credits') && (
            <Button variant="secondary" aria-expanded={packsOpen} onClick={() => setPacksFor(packsOpen ? undefined : error ?? undefined)}>{t('actions.buyCredits')}</Button>
          )}
          {actions.includes('upgrade') && (
            <Button variant="primary" onClick={() => go(upgradeHref(target))}>{tCommon('upgrade')}</Button>
          )}
        </div>
      </div>
    </SlideOutPanel>
  );
}

/** The ONE mounted wall (the app layout renders it once): shows whatever refusal the store holds. */
export function PlanLimitWallHost() {
  const state = useSyncExternalStore(subscribePlanLimitWall, planLimitWallSnapshot, () => null);
  return <PlanLimitWall error={state?.error ?? null} onClose={closePlanLimitWall} />;
}
