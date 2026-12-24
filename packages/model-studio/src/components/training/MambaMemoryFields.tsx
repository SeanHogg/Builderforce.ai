/** The Mamba full-model and memory-training inputs of the training panel; state is {@link useMambaTraining}'s. */
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { MambaTraining } from './useMambaTraining';

const MUTED = { color: 'var(--text-secondary)' } as const;

export function MambaTrainingFields({ mamba, epochs, onEpochs }: { mamba: MambaTraining; epochs: number; onEpochs: (epochs: number) => void }) {
  const t = useStudioT('aiTraining');
  const { LabelField } = useStudioHost().ui;
  const { providerConfig, setProviderConfig } = mamba;
  return (
    <div className="space-y-2">
      <LabelField label={t('trainingCode')}>
        <textarea
          value={mamba.trainCode}
          onChange={(e) => mamba.setTrainCode(e.target.value)}
          placeholder={t('trainingCodePlaceholder')}
          className="ui-input ui-textarea font-mono text-xs"
          rows={5}
        />
      </LabelField>
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        <LabelField label={t('modelDim')}>
          <input type="number" min={64} max={2048} step={64} className="ui-input" value={providerConfig.dModel ?? 512}
            onChange={(e) => setProviderConfig((c) => ({ ...c, dModel: parseInt(e.target.value) || 512 }))} />
        </LabelField>
        <LabelField label={t('layers')}>
          <input type="number" min={1} max={32} className="ui-input" value={providerConfig.numLayers ?? 8}
            onChange={(e) => setProviderConfig((c) => ({ ...c, numLayers: parseInt(e.target.value) || 8 }))} />
        </LabelField>
        <LabelField label={t('epochs')}>
          <input type="number" min={1} max={20} className="ui-input" value={epochs} onChange={(e) => onEpochs(parseInt(e.target.value) || 3)} />
        </LabelField>
        <label className="flex items-end gap-1.5 pb-1.5 cursor-pointer select-none text-xs" style={{ color: 'var(--text-primary)' }}>
          <input type="checkbox" checked={providerConfig.wsla ?? false} onChange={(e) => setProviderConfig((c) => ({ ...c, wsla: e.target.checked }))} />
          {t('wslaMode')}
        </label>
      </div>
      <p className="text-xs" style={MUTED}>{providerConfig.wsla ? t('wslaOn') : t('wslaOff')}</p>
    </div>
  );
}

export function MemorySequencesField({ mamba }: { mamba: MambaTraining }) {
  const t = useStudioT('aiTraining');
  const { LabelField } = useStudioHost().ui;
  return (
    <LabelField label={t('memorySequences')}>
      <textarea
        value={mamba.memorySequences}
        onChange={(e) => mamba.setMemorySequences(e.target.value)}
        placeholder={t('memoryPlaceholder')}
        className="ui-input ui-textarea text-xs"
        rows={4}
      />
      <span className="text-xs" style={MUTED}>{t('memoryHint')}</span>
    </LabelField>
  );
}
