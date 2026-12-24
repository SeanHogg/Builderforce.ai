/** The training panel's mode switch (behavior / memory / hybrid / Mamba) and the chosen mode's description. */
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { TrainingMode } from '../../types';

const MODES: ReadonlyArray<{ id: TrainingMode; label: string; description: string }> = [
  { id: 'behavior', label: 'modeBehavior', description: 'descBehavior' },
  { id: 'memory', label: 'modeMemory', description: 'descMemory' },
  { id: 'hybrid', label: 'modeHybrid', description: 'descHybrid' },
  { id: 'mamba', label: 'modeMamba', description: 'descMamba' },
];

export function TrainingModeSelector({ mode, onMode }: { mode: TrainingMode; onMode: (mode: TrainingMode) => void }) {
  const t = useStudioT('aiTraining');
  const { SegmentedControl } = useStudioHost().ui;
  const current = MODES.find((entry) => entry.id === mode) ?? MODES[0]!;
  return (
    <div>
      <div className="ui-field__label mb-1">{t('trainingMode')}</div>
      <SegmentedControl block ariaLabel={t('trainingMode')} value={mode} onChange={onMode} options={MODES.map((entry) => ({ value: entry.id, label: t(entry.label) }))} />
      <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>{t(current.description)}</p>
    </div>
  );
}
