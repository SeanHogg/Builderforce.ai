import { useTranslations } from 'next-intl';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useTheme } from '@/lib/useTheme';

/** Dark / Light / System in the account menu, signed in or not: one segmented group, one choice, applied live. */
export function AccountAppearance() {
  const t = useTranslations('accountMenu');
  const { preference, setPreference } = useTheme();
  return (
    <div className="account-menu__section account-menu__appearance">
      <span className="account-menu__appearance-label">{t('theme')}</span>
      <SegmentedControl
        block
        ariaLabel={t('theme')}
        value={preference}
        onChange={setPreference}
        options={[
          { value: 'dark', label: t('themeDark'), icon: 'moon' },
          { value: 'light', label: t('themeLight'), icon: 'sun' },
          { value: 'system', label: t('themeSystem'), icon: 'monitor' },
        ]}
      />
    </div>
  );
}
