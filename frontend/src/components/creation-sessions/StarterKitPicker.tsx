import { useTranslations } from 'next-intl';
import { listStarterKits } from '@builderforce/ide-templates/kits';
import { useLocalizedModalities } from '@/lib/useModalityCopy';
import { StartChoiceCard } from './StartChoiceCard';

type Kit = ReturnType<typeof listStarterKits>[number];

const allKits = listStarterKits();
const agentKits = allKits.filter((kit) => kit.category === 'agents');
const appKits = allKits.filter((kit) => kit.category !== 'agents');

/** Every starter kit as a card, the AI agent teams first under their own heading; choosing one starts it. */
export function StarterKitPicker({ className, disabled, busyKitId, onStart }: {
  /** The host's card grid. */
  className: string;
  disabled: boolean;
  /** The kit being created now, if this host waits for it. */
  busyKitId?: string | null;
  onStart: (kit: Kit) => void;
}) {
  const t = useTranslations('creationCanvas');
  const modalities = useLocalizedModalities();
  // A kit wears its modality's icon: mobile for phone apps, web otherwise; an agent team is wordless of either.
  const appearance = (kit: Kit) => {
    const phone = kit.formFactor === 'phone';
    const agents = kit.category === 'agents';
    return {
      icon: modalities.find((modality) => modality.id === (phone ? 'mobile' : 'designer'))?.icon,
      tagline: t(agents ? 'surface.app.start.agentsKitTagline' : phone ? 'surface.app.start.mobileKitTagline' : 'surface.app.start.kitTagline'),
    };
  };
  const cards = (kits: Kit[]) => kits.map((kit) => (
    <StartChoiceCard
      key={kit.value}
      choice={{ id: kit.value, label: kit.label, ...appearance(kit) }}
      busy={busyKitId === kit.value}
      disabled={disabled}
      busyLabel={t('surface.app.start.creating')}
      onChoose={() => onStart(kit)}
    />
  ));
  return (
    <div className={className} role="group" aria-label={t('starterKitLabel')}>
      {agentKits.length > 0 && (
        <>
          <strong>{t('starterKitAgentsLabel')}</strong>
          {cards(agentKits)}
        </>
      )}
      <strong>{t('starterKitLabel')}</strong>
      {cards(appKits)}
    </div>
  );
}
