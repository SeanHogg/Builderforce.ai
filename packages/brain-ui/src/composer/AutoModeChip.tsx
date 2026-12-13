/**
 * The Auto-approve switch beside Send/Stop: one pill, `aria-pressed`, whose tooltip says what a press does.
 * Same state as the `/` menu's Auto row (`options.autoMode`); renders nothing on a surface without one.
 */
import type { ComposerLabels } from './labels';

export interface AutoModeChipProps {
  autoMode?: { enabled: boolean; onChange: (on: boolean) => void };
  labels: Pick<ComposerLabels, 'autoChip' | 'autoChipOnHint' | 'autoChipOffHint'>;
  disabled?: boolean;
}

export function AutoModeChip({ autoMode, labels, disabled = false }: AutoModeChipProps) {
  if (!autoMode) return null;
  const hint = autoMode.enabled ? labels.autoChipOnHint : labels.autoChipOffHint;
  return (
    <button
      type="button"
      className="bf-cmp-autochip"
      aria-pressed={autoMode.enabled}
      title={hint}
      aria-label={`${labels.autoChip}: ${hint}`}
      disabled={disabled}
      onClick={() => autoMode.onChange(!autoMode.enabled)}
    >
      {labels.autoChip}
    </button>
  );
}
