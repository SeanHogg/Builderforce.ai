/** The behavior run's hyper-parameters: LoRA rank (adapter rung only), epochs, batch size and learning rate. */
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { TrainingConfig } from '../../types';

interface TrainingParamsGridProps {
  config: TrainingConfig;
  onConfig: (update: (config: TrainingConfig) => TrainingConfig) => void;
  /** The rank is an adapter setting; the all-weights rungs have none. */
  showRank: boolean;
}

export function TrainingParamsGrid({ config, onConfig, showRank }: TrainingParamsGridProps) {
  const t = useStudioT('aiTraining');
  const { LabelField } = useStudioHost().ui;
  return (
    <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
      {showRank && (
        <LabelField label={t('loraRank')}>
          <input type="number" min={1} max={64} className="ui-input" value={config.loraRank}
            onChange={(e) => onConfig((c) => ({ ...c, loraRank: parseInt(e.target.value) || 8 }))} />
        </LabelField>
      )}
      <LabelField label={t('epochs')}>
        <input type="number" min={1} max={20} className="ui-input" value={config.epochs}
          onChange={(e) => onConfig((c) => ({ ...c, epochs: parseInt(e.target.value) || 3 }))} />
      </LabelField>
      <LabelField label={t('batchSize')}>
        <input type="number" min={1} max={32} className="ui-input" value={config.batchSize}
          onChange={(e) => onConfig((c) => ({ ...c, batchSize: parseInt(e.target.value) || 4 }))} />
      </LabelField>
      <LabelField label={t('learningRate')}>
        <input type="number" step={0.00001} min={0.000001} max={0.01} className="ui-input" value={config.learningRate}
          onChange={(e) => onConfig((c) => ({ ...c, learningRate: parseFloat(e.target.value) || 0.0002 }))} />
      </LabelField>
    </div>
  );
}
