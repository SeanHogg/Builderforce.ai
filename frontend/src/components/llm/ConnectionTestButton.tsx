import type { useTranslations } from 'next-intl';
import { GateHint } from '@/components/ui/GateHint';
import { useDeveloperGate } from '@/lib/useDeveloperGate';
import { buttonPrimary } from './providerKeysStyles';

type ProbeT = ReturnType<typeof useTranslations>;

/** The Test button of every model connection: disabled below the Developer role, with that role as its title. */
export function ConnectionTestButton({ testing, configured = true, onTest, t }: {
  testing: boolean;
  configured?: boolean;
  onTest: () => void;
  /** The `providerKeys` translator. */
  t: ProbeT;
}) {
  const gate = useDeveloperGate('integrations.test');
  const disabled = testing || !configured || !gate.allowed;
  return (
    <button type="button" onClick={onTest} disabled={disabled} title={gate.title} style={{ ...buttonPrimary, opacity: disabled ? 0.5 : 1 }}>
      {testing ? t('diagnostic.testing') : t('diagnostic.test')}
    </button>
  );
}

/**
 * What to know before pressing Test, once per surface that has one. A probe is a genuine upstream
 * request billed to the account under test, and an operator who clicks it should not discover that
 * from their provider's spend dashboard afterwards. Someone who may not test reads the role instead,
 * in words, because a touch screen never shows the button's tooltip.
 */
export function ConnectionTestNote({ t }: { t: ProbeT }) {
  const { title } = useDeveloperGate('integrations.test');
  return (
    <div style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.5 }}>
      {title === undefined ? t('diagnostic.testCost') : <GateHint>{t('diagnostic.test')}: {title}</GateHint>}
    </div>
  );
}
