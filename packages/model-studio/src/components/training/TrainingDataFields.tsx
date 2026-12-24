/**
 * Where the training data comes from: the data boundary (workspace or local-only), the local
 * examples, or the workspace dataset with its generator and the governance verdict on it —
 * shown where the corpus is chosen rather than after the run is refused.
 */
import type { evaluateDatasetUse } from '@builderforce/creation-canvas-contract';
import { useStudioHost, useStudioRoleGate, useStudioT } from '../../host/ModelStudioHost';
import type { Dataset } from '../../types';
import type { TrainingDataMode } from '../../engine/protocol';

type CorpusVerdict = ReturnType<typeof evaluateDatasetUse>;

interface TrainingDataFieldsProps {
  dataMode: TrainingDataMode;
  onDataMode: (mode: TrainingDataMode) => void;
  workspaceEnabled: boolean;
  localText: string;
  onLocalText: (text: string) => void;
  datasets: Dataset[];
  datasetId: string;
  onDatasetId: (id: string) => void;
  corpusGate: CorpusVerdict | null;
  genModel: string;
  onGenModel: (model: string) => void;
  canGenerate: boolean;
  isGenerating: boolean;
  onGenerate: () => void;
}

export function TrainingDataFields(props: TrainingDataFieldsProps) {
  const t = useStudioT('aiTraining');
  const { Select, Button, LabelField } = useStudioHost().ui;
  const { dataMode, corpusGate } = props;
  const developerGate = useStudioRoleGate('developer');
  return (
    <div className="space-y-2">
      <LabelField label={t('dataBoundary')}>
        <Select value={dataMode} onChange={(e) => props.onDataMode(e.target.value as TrainingDataMode)} className="ui-input">
          <option value="workspace" disabled={!props.workspaceEnabled}>{t('dataModeWorkspace')}</option>
          <option value="local-only">{t('dataModeLocalOnly')}</option>
        </Select>
      </LabelField>
      {dataMode === 'local-only' ? (
        <LabelField label={t('localExamplesLabel')}>
          <textarea
            value={props.localText}
            onChange={(e) => props.onLocalText(e.target.value)}
            placeholder={t('localExamplesPlaceholder')}
            className="ui-input ui-textarea text-xs"
            rows={6}
          />
          <span className="text-xs" style={{ color: 'var(--success-text)' }}>{t('localEnforcedNotice')}</span>
        </LabelField>
      ) : (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="ui-field__label">{t('trainingDataset')}</span>
            {/* Generating writes a workspace dataset — a Developer action, disabled (never hidden) for a role that cannot. */}
            <Button type="button" size="sm" variant="secondary" onClick={props.onGenerate} disabled={props.isGenerating || !props.canGenerate || !developerGate.allowed} title={developerGate.hint}>
              {props.isGenerating ? t('generating') : t('generate')}
            </Button>
          </div>
          <Select value={props.datasetId} onChange={(e) => props.onDatasetId(e.target.value)} className="ui-input">
            <option value="">{t('noDataset')}</option>
            {props.datasets.map((d) => (
              <option key={d.id} value={d.id}>{t('datasetOption', { name: d.name, count: d.example_count })}</option>
            ))}
          </Select>
          {corpusGate && !corpusGate.allowed && (
            <p role="status" className="text-xs rounded px-2 py-1.5" style={{ background: 'var(--surface-raised)', color: 'var(--text-primary)', border: '1px solid var(--warning)' }}>
              <strong>{t('corpusRefused')}</strong>{' '}
              <span style={{ color: 'var(--text-secondary)' }}>{corpusGate.reason}</span>
            </p>
          )}
          <input
            type="text"
            value={props.genModel}
            onChange={(e) => props.onGenModel(e.target.value)}
            placeholder={t('genModelPlaceholder')}
            className="ui-input"
            title={t('genModelTitle')}
          />
        </div>
      )}
    </div>
  );
}
