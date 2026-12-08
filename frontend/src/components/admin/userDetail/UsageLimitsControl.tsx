import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useToast } from '@/components/ToastProvider';
import { useErrorText } from '@/i18n/useErrorMessage';
import { adminApi, type AdminUser } from '@/lib/adminApi';

/** The three stored settings, as the segmented control's values. */
export type UsageLimitsChoice = 'default' | 'exempt' | 'enforced';

/**
 * The choices in display order, each with its label key under `admin` — the registry the
 * catalog test resolves against every locale.
 */
export const USAGE_LIMITS_CHOICES: readonly { value: UsageLimitsChoice; labelKey: string }[] = [
  { value: 'default', labelKey: 'users.drawer.usageLimits.options.default' },
  { value: 'exempt', labelKey: 'users.drawer.usageLimits.options.exempt' },
  { value: 'enforced', labelKey: 'users.drawer.usageLimits.options.enforced' },
];

/** Every literal key this control renders, also resolved by the catalog test. */
export const USAGE_LIMITS_COPY_KEYS = [
  'users.drawer.usageLimits.title',
  'users.drawer.usageLimits.help',
  'users.drawer.usageLimits.currentExempt',
  'users.drawer.usageLimits.currentEnforced',
  'users.drawer.usageLimits.saved',
] as const;

const toChoice = (exempt: boolean | null | undefined): UsageLimitsChoice =>
  exempt === true ? 'exempt' : exempt === false ? 'enforced' : 'default';

const toExempt = (choice: UsageLimitsChoice): boolean | null =>
  choice === 'exempt' ? true : choice === 'enforced' ? false : null;

/**
 * Admin ▸ Users ▸ one user ▸ "Plan limits & upgrade prompts". Owns only this setting: the
 * stored choice (optimistic, rolled back on failure) and the effective verdict it implies.
 * The verdict starts from the server's `limitsExempt`; after a change it is re-derived with the
 * same rule the server applies (default = exempt iff superadmin) until the list reloads.
 */
export function UsageLimitsControl({ user }: { user: AdminUser }) {
  const t = useTranslations('admin');
  const toast = useToast();
  const errorText = useErrorText();
  const [choice, setChoice] = useState<UsageLimitsChoice>(toChoice(user.usageLimitsExempt));
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);

  const derived = choice === 'default' ? user.isSuperadmin : choice === 'exempt';
  const effective = !changed && typeof user.limitsExempt === 'boolean' ? user.limitsExempt : derived;

  async function choose(next: UsageLimitsChoice) {
    if (busy || next === choice) return;
    const previous = choice;
    const previousChanged = changed;
    setChoice(next);
    setChanged(true);
    setBusy(true);
    try {
      await adminApi.setUserUsageLimits(user.id, toExempt(next));
      toast.success(t('users.drawer.usageLimits.saved'));
    } catch (e) {
      setChoice(previous);
      setChanged(previousChanged);
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const title = t('users.drawer.usageLimits.title');
  return (
    <section style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 8 }} aria-busy={busy}>
      <h3 style={{ margin: 0, fontSize: 'var(--font-size-small)', color: 'var(--text-primary)' }}>{title}</h3>
      <SegmentedControl
        ariaLabel={title}
        value={choice}
        onChange={(next) => void choose(next)}
        options={USAGE_LIMITS_CHOICES.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
      />
      <p role="status" style={{ margin: 0, fontSize: 'var(--font-size-small)', color: effective ? 'var(--success-text)' : 'var(--text-primary)' }}>
        {effective ? t('users.drawer.usageLimits.currentExempt') : t('users.drawer.usageLimits.currentEnforced')}
      </p>
      <p style={{ margin: 0, fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>
        {t('users.drawer.usageLimits.help')}
      </p>
    </section>
  );
}
