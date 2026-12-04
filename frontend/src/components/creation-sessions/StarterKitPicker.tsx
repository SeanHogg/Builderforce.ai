import { useTranslations } from 'next-intl';
import { listStarterKits } from '@builderforce/ide-templates/kits';
import { useLocalizedModalities } from '@/lib/useModalityCopy';
import { StartChoiceCard } from './StartChoiceCard';

const kits = listStarterKits();

/** Every starter kit as a card; choosing one starts it. */
export function StarterKitPicker({ className, disabled, busyKitId, onStart }: {
  /** The host's card grid. */
  className: string;
  disabled: boolean;
  /** The kit being created now, if this host waits for it. */
  busyKitId?: string | null;
  onStart: (kit: (typeof kits)[number]) => void;
}) {
  const t = useTranslations('creationCanvas');
  // A kit is a web app, so it wears the web modality's icon.
  const icon = useLocalizedModalities().find((modality) => modality.id === 'designer')?.icon;
  return (
    <div className={className} role="group" aria-label={t('starterKitLabel')}>
      <strong>{t('starterKitLabel')}</strong>
      {kits.map((kit) => (
        <StartChoiceCard
          key={kit.value}
          choice={{ id: kit.value, label: kit.label, tagline: t('surface.app.start.kitTagline'), icon }}
          busy={busyKitId === kit.value}
          disabled={disabled}
          busyLabel={t('surface.app.start.creating')}
          onChoose={() => onStart(kit)}
        />
      ))}
    </div>
  );
}
