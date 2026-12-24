/**
 * Method × executor × format — the training target, picked from registry data
 * (`TRAIN_METHODS` without `rag-index`, `TRAIN_EXECUTORS` filtered for the method).
 * An executor that cannot run is still listed, disabled, with the reason, so "not on this
 * release" reads differently from "not possible". Presentational: the state is
 * {@link useTrainingJobSetup}'s.
 */
import { useId } from 'react';
import type { ArtifactFormat, TrainExecutorId } from '@builderforce/model-artifact';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { BrowserTrainMethod } from '../../engine/browserRungs';
import { TRAINABLE_METHODS, type ExecutorUnavailable } from '../../engine/trainTargets';
import { BROWSER_TRAINING_LIMIT_MILLIONS } from '../../engine/protocol';
import { REFUSAL_KEYS, type TrainingJobSetup } from './useTrainingJobSetup';

const METHOD_KEYS: Record<BrowserTrainMethod, { label: string; hint: string }> = {
  lora: { label: 'methodLora', hint: 'methodLoraHint' },
  cpt: { label: 'methodCpt', hint: 'methodCptHint' },
  full: { label: 'methodFull', hint: 'methodFullHint' },
};

const EXECUTOR_KEYS: Record<TrainExecutorId, string> = {
  'browser-webgpu': 'executorBrowser',
  notebook: 'executorNotebook',
  'bfi-local': 'executorBfiLocal',
};

const UNAVAILABLE_KEYS: Record<ExecutorUnavailable, string> = {
  'executor-unsupported': 'executorUnsupportedReason',
  'executor-disabled': 'executorDisabledReason',
  'exceeds-browser-limit': 'executorExceedsBrowserReason',
};

type PickerState = Pick<
  TrainingJobSetup,
  'method' | 'setMethod' | 'executor' | 'setExecutor' | 'format' | 'setFormat' | 'choices' | 'refusal' | 'hfRepo' | 'setHfRepo' | 'needsHfRepo'
>;

export function TrainMethodExecutorPicker({ setup }: { setup: PickerState }) {
  const t = useStudioT('aiTraining');
  const { Select, SegmentedControl, LabelField } = useStudioHost().ui;
  const groupName = useId();
  const selected = setup.choices.find((choice) => choice.id === setup.executor);
  const methodEntry = TRAINABLE_METHODS.find((entry) => entry.id === setup.method);
  return (
    <div className="space-y-3">
      <div>
        <div className="ui-field__label mb-1">{t('trainMethod')}</div>
        <SegmentedControl
          block
          ariaLabel={t('trainMethod')}
          value={setup.method}
          onChange={setup.setMethod}
          options={TRAINABLE_METHODS.map((entry) => ({ value: entry.id, label: t(METHOD_KEYS[entry.id].label) }))}
        />
        <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
          {t(METHOD_KEYS[setup.method].hint)}{' '}
          {methodEntry && t(methodEntry.needs === 'corpus' ? 'methodNeedsCorpus' : 'methodNeedsInstruction')}
        </p>
      </div>

      <fieldset className="space-y-1" style={{ border: 'none', padding: 0, margin: 0 }}>
        <legend className="ui-field__label mb-1">{t('trainExecutor')}</legend>
        {setup.choices.map((choice) => {
          const disabled = !!choice.unavailable;
          return (
            <label
              key={choice.id}
              className="flex items-start gap-2 rounded px-2 py-1.5 text-xs"
              style={{
                border: `1px solid ${setup.executor === choice.id ? 'var(--border-accent)' : 'var(--border-subtle)'}`,
                background: setup.executor === choice.id ? 'var(--accent-subtle)' : 'var(--surface-raised)',
                color: disabled ? 'var(--text-muted)' : 'var(--text-primary)',
                cursor: disabled ? 'not-allowed' : 'pointer',
              }}
            >
              <input
                type="radio"
                name={groupName}
                value={choice.id}
                checked={setup.executor === choice.id}
                disabled={disabled}
                onChange={() => setup.setExecutor(choice.id)}
                className="mt-0.5"
              />
              <span className="min-w-0">
                <span className="block font-semibold">{t(EXECUTOR_KEYS[choice.id])}</span>
                {choice.unavailable && (
                  <span className="block" style={{ color: 'var(--text-secondary)' }}>
                    {t(UNAVAILABLE_KEYS[choice.unavailable], { limit: BROWSER_TRAINING_LIMIT_MILLIONS })}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>

      {selected && selected.formats.length > 1 && setup.format && (
        <LabelField label={t('targetFormat')}>
          <Select value={setup.format} onChange={(event) => setup.setFormat(event.target.value as ArtifactFormat)} className="ui-input">
            {selected.formats.map((format) => <option key={format} value={format}>{format}</option>)}
          </Select>
        </LabelField>
      )}

      {setup.needsHfRepo && (
        <LabelField label={t('hfBaseRepo')}>
          <input
            type="text"
            className="ui-input"
            value={setup.hfRepo}
            onChange={(event) => setup.setHfRepo(event.target.value)}
            placeholder={t('hfBaseRepoPlaceholder')}
            aria-label={t('hfBaseRepo')}
          />
        </LabelField>
      )}

      {setup.refusal && (
        <p role="status" className="text-xs rounded px-2 py-1.5" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)', border: '1px solid var(--warning-border)' }}>
          {t(REFUSAL_KEYS[setup.refusal])}
        </p>
      )}
    </div>
  );
}
