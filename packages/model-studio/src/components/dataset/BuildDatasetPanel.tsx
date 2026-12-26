/**
 * Build dataset — the Studio door to `POST /api/ide/datasets/build` (docs/specs/own-model.md §4,
 * Knowledge → dataset), the same on the web, in VS Code and in Synapse. Pick a source (the API's
 * registry plus any source only this host can read), fill that source's options (registry data,
 * `datasetSourceFields.ts`), name it, pick the method and the held-out ratio, build. The result
 * names the split counts and the journey trace the build minted, which opens the pipeline timeline.
 */
import type { CSSProperties, ReactElement } from 'react';
import { TRAIN_METHODS, type TrainMethod } from '@builderforce/model-artifact';
import { useStudioHost, useStudioRoleGate, useStudioT } from '../../host/ModelStudioHost';
import type { BuiltDataset } from '../../client';
import { SOURCE_FIELDS, parseListField, type SourceField } from './datasetSourceFields';
import { builtCounts, useDatasetBuild, type DatasetBuildState, type PickerSource } from './useDatasetBuild';

export interface BuildDatasetPanelProps {
  projectId: number | string;
  onBuilt?(dataset: BuiltDataset): void;
  onOpenJourney?(traceId: string): void;
}

const inputStyle: CSSProperties = {
  width: '100%', boxSizing: 'border-box', background: 'var(--bg-deep)', color: 'var(--text-primary)',
  border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '7px 10px', fontSize: '0.8rem',
};
const gridStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 12 };

/** One option input per field kind: data → control, no per-source branches. */
const FIELD_INPUTS: Record<SourceField['kind'], (field: SourceField, state: DatasetBuildState, label: string) => ReactElement> = {
  text: (field, state, label) => (
    <textarea aria-label={label} rows={3} style={{ ...inputStyle, resize: 'vertical' }} value={String(state.values[field.key] ?? '')} onChange={(e) => state.setValue(field.key, e.target.value)} />
  ),
  list: (field, state, label) => (
    <input aria-label={label} style={inputStyle} value={(state.values[field.key] as string[] | undefined)?.join(', ') ?? ''} onChange={(e) => state.setValue(field.key, parseListField(e.target.value))} />
  ),
  number: (field, state, label) => (
    <input
      aria-label={label} type="number" min={field.min} max={field.max} style={inputStyle}
      value={state.values[field.key] === undefined ? '' : String(state.values[field.key])}
      onChange={(e) => state.setValue(field.key, e.target.value === '' ? undefined : Number(e.target.value))}
    />
  ),
  checkbox: (field, state, label) => (
    <input aria-label={label} type="checkbox" checked={state.values[field.key] === true} onChange={(e) => state.setValue(field.key, e.target.checked)} />
  ),
};

function sourceLabel(source: PickerSource, t: (key: string) => string): string {
  return source.kind === 'host' ? source.label : t(`build.source.${source.id}`);
}

export function BuildDatasetPanel({ projectId, onBuilt, onOpenJourney }: BuildDatasetPanelProps) {
  const { ui, format } = useStudioHost();
  const t = useStudioT('modelStudio');
  const state = useDatasetBuild(projectId);
  const { source } = state;
  const fields = source?.kind === 'api' ? SOURCE_FIELDS[source.id] ?? [] : [];
  const counts = state.built ? builtCounts(state.built) : null;
  // Building is a Developer action (the server's requireRole): disabled with the role sentence, never hidden.
  const developerGate = useStudioRoleGate('developer');

  const build = async () => {
    const result = await state.build();
    if (result) onBuilt?.(result);
  };

  return (
    <section aria-labelledby="ms-build-title" style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 'clamp(12px, 3vw, 20px)', color: 'var(--text-primary)' }}>
      <div>
        <h2 id="ms-build-title" style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>{t('build.title')}</h2>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.8rem', lineHeight: 1.5 }}>{t('build.intro')}</p>
      </div>

      <div style={gridStyle}>
        <ui.LabelField label={t('build.sourceLabel')}>
          <ui.Select value={state.selected} onChange={(e) => state.setSelected(e.target.value)} disabled={state.sources.length === 0} aria-label={t('build.sourceLabel')} style={inputStyle}>
            {state.sources.length === 0 && <option value="">{state.loading ? t('common.loading') : t('build.noSources')}</option>}
            {state.sources.map((s) => <option key={s.key} value={s.key}>{sourceLabel(s, t)}</option>)}
          </ui.Select>
        </ui.LabelField>
        <ui.LabelField label={t('build.nameLabel')}>
          <input aria-label={t('build.nameLabel')} style={inputStyle} value={state.name} placeholder={t('build.namePlaceholder')} onChange={(e) => state.setName(e.target.value)} />
        </ui.LabelField>
        <ui.LabelField label={t('build.methodLabel')}>
          <ui.Select value={state.method} onChange={(e) => state.setMethod(e.target.value as TrainMethod)} aria-label={t('build.methodLabel')} style={inputStyle}>
            {TRAIN_METHODS.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
          </ui.Select>
        </ui.LabelField>
        <ui.LabelField label={t('build.evalRatioLabel')}>
          <input
            aria-label={t('build.evalRatioLabel')} type="number" min={0} max={0.5} step={0.05} style={inputStyle}
            value={state.evalRatio} onChange={(e) => state.setEvalRatio(Math.max(0, Math.min(0.5, Number(e.target.value) || 0)))}
          />
        </ui.LabelField>
      </div>

      {source?.kind === 'host' && source.description && <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>{source.description}</p>}
      {source?.kind === 'api' && <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>{t(`build.sourceHint.${source.id}`)}</p>}

      {fields.length > 0 && (
        <div style={gridStyle}>
          {fields.map((field) => {
            const label = t(`build.field.${field.labelKey}`);
            return <ui.LabelField key={field.key} label={label}>{FIELD_INPUTS[field.kind](field, state, label)}</ui.LabelField>;
          })}
        </div>
      )}

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <ui.Button variant="primary" onClick={() => void build()} disabled={!source || state.building || !developerGate.allowed} title={developerGate.hint} loading={state.building}>
          {state.building ? t('build.building') : t('build.run')}
        </ui.Button>
      </div>

      {state.error && (
        <div role="alert" style={{ borderLeft: '3px solid var(--error)', background: 'var(--bg-elevated)', color: 'var(--error-text)', padding: '8px 12px', borderRadius: 'var(--radius-md)', fontSize: '0.78rem' }}>
          {state.error}
        </div>
      )}

      {state.built && (
        <div role="status" style={{ border: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', borderRadius: 'var(--radius-lg)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{t('build.done', { name: state.built.name })}</div>
          {counts && (
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 96px), 1fr))', gap: 8, fontSize: '0.78rem' }}>
              {(['rows', 'trainRows', 'evalRows'] as const).map((key) => (
                <div key={key}>
                  <dt style={{ color: 'var(--text-muted)', fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t(`metric.${key}`)}</dt>
                  <dd style={{ margin: 0, fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{format.number(counts[key])}</dd>
                </div>
              ))}
            </dl>
          )}
          {counts?.incompleteSplit && (
            <div role="alert" style={{ color: 'var(--text-primary)', fontSize: '0.8rem', overflowWrap: 'anywhere' }}>
              {t('build.incompleteSplit')}
            </div>
          )}
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', overflowWrap: 'anywhere' }}>
            {t('build.datasetId', { id: state.built.id })} · {t('build.traceId', { id: state.built.traceId })}
          </div>
          {onOpenJourney && state.built.traceId && (
            <div>
              <ui.Button variant="secondary" size="sm" onClick={() => onOpenJourney(state.built!.traceId)}>{t('build.viewPipeline')}</ui.Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
