import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { Button } from '@/components/ui';
import { apiBalanceApi, type ApiAutoReload } from '@/lib/apiBalanceClient';
import { dollarsToCents } from '@/lib/apiTopUpAmount';
import { useApiPriceCard } from '@/lib/useApiPriceCard';
import { faultText } from '@/lib/apiClient';

const toDollars = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2));
/** Why the platform switched the rule off, when the catalog has a message for it. */
const KNOWN_DISABLED_REASONS = new Set(['card_declined']);

/**
 * Opt-in auto-reload for the API wallet: when the balance falls below the threshold, the saved
 * card is charged the reload amount, up to a monthly ceiling the owner sets. Unset amounts are
 * empty inputs; enabling needs all three and a saved card (the first top-up saves one). A decline
 * turns the rule off server-side and says why, so the panel always shows what the server holds.
 */
export function ApiAutoReloadPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('apiBalance');
  const { card } = useApiPriceCard();
  const [enabled, setEnabled] = useState(false);
  const [threshold, setThreshold] = useState('');
  const [reload, setReload] = useState('');
  const [ceiling, setCeiling] = useState('');
  const [hasSavedCard, setHasSavedCard] = useState(true);
  const [disabledReason, setDisabledReason] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const apply = (settings: ApiAutoReload) => {
    setEnabled(settings.enabled);
    setThreshold(toDollars(settings.thresholdCents));
    setReload(toDollars(settings.reloadCents));
    setCeiling(toDollars(settings.monthlyCeilingCents));
    setHasSavedCard(settings.hasSavedCard);
    setDisabledReason(settings.disabledReason);
  };

  // Each opening starts without the last opening's error or saved notice (state adjusted during render, not in an effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setError(null);
      setSaved(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    apiBalanceApi.autoReload().then(apply).catch((cause: unknown) => setError(faultText(cause, t('loadFailed'))));
  }, [open, t]);

  const parse = (value: string) => (value.trim() === '' ? null : dollarsToCents(value));
  const thresholdCents = parse(threshold);
  const reloadCents = parse(reload);
  const ceilingCents = parse(ceiling);
  // Non-empty text that is not money is never valid; an empty amount is valid only while disabled.
  const unreadable = [threshold, reload, ceiling].some((value) => value.trim() !== '' && dollarsToCents(value) === null);
  const minimum = card?.minimumTopUpCents ?? 0;
  const complete = thresholdCents !== null && reloadCents !== null && ceilingCents !== null;
  const rangeOk = (reloadCents === null || reloadCents >= minimum) && (reloadCents === null || ceilingCents === null || ceilingCents >= reloadCents);
  const valid = !unreadable && rangeOk && (!enabled || complete);

  const save = async () => {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      apply(await apiBalanceApi.saveAutoReload({ enabled, thresholdCents, reloadCents, monthlyCeilingCents: ceilingCents }));
      setSaved(true);
    } catch (cause) {
      setError(faultText(cause, t('saveFailed')));
    } finally {
      setBusy(false);
    }
  };

  const placeholderFor = (cents: number | null) => (cents === null || minimum === 0 ? '' : toDollars(cents));
  const field = (label: string, value: string, set: (next: string) => void, placeholder: string) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={labelStyle}>{label}</span>
      <input
        type="text"
        inputMode="decimal"
        className="ui-input"
        value={value}
        placeholder={placeholder}
        disabled={busy}
        onChange={(event) => { set(event.target.value); setSaved(false); }}
      />
    </label>
  );

  return (
    <SlideOutPanel open={open} onClose={onClose} title={t('autoReloadTitle')} width="sheet">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p style={labelStyle}>{t('autoReloadIntro')}</p>
        {disabledReason && (
          <p role="alert" style={{ ...labelStyle, color: 'var(--danger)' }}>
            {KNOWN_DISABLED_REASONS.has(disabledReason) ? t(`disabledReason.${disabledReason}`) : t('disabledReason.other')}
          </p>
        )}
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--text-primary)' }}>
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy || !hasSavedCard}
            onChange={(event) => { setEnabled(event.target.checked); setSaved(false); }}
          />
          {t('autoReloadEnable')}
        </label>
        {!hasSavedCard && <p data-testid="no-saved-card" style={labelStyle}>{t('noCardHint')}</p>}
        {field(t('threshold'), threshold, setThreshold, placeholderFor(minimum))}
        {field(t('reloadAmount'), reload, setReload, placeholderFor(minimum))}
        {field(t('monthlyCeiling'), ceiling, setCeiling, placeholderFor(minimum * 5))}
        {!valid && <p role="alert" style={{ ...labelStyle, color: 'var(--danger)' }}>{t('autoReloadInvalid')}</p>}
        {error && <p role="alert" style={{ ...labelStyle, color: 'var(--danger)' }}>{error}</p>}
        {saved && <p role="status" style={labelStyle}>{t('saved')}</p>}
        <div>
          <Button variant="primary" onClick={() => void save()} disabled={!valid || busy} loading={busy}>{t('save')}</Button>
        </div>
      </div>
    </SlideOutPanel>
  );
}

const labelStyle: React.CSSProperties = { fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)', margin: 0 };
