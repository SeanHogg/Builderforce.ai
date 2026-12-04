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
  const modalities = useLocalizedModalities();
  // A kit wears its modality's icon: mobile for phone apps, web otherwise.
  const appearance = (kit: (typeof kits)[number]) => {
    const phone = kit.formFactor === 'phone';
    return {
      icon: modalities.find((modality) => modality.id === (phone ? 'mobile' : 'designer'))?.icon,
      tagline: t(phone ? 'surface.app.start.mobileKitTagline' : 'surface.app.start.kitTagline'),
    };
  };
  return (
    <div className={className} role="group" aria-label={t('starterKitLabel')}>
      <strong>{t('starterKitLabel')}</strong>
      {kits.map((kit) => (
        <StartChoiceCard
          key={kit.value}
          choice={{ id: kit.value, label: kit.label, ...appearance(kit) }}
          busy={busyKitId === kit.value}
          disabled={disabled}
          busyLabel={t('surface.app.start.creating')}
          onChoose={() => onStart(kit)}
        />
      ))}
    </div>
  );
}
