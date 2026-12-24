/**
 * My models — every artifact the tenant owns (docs/specs/own-model.md §4): its format, the base it
 * started from, its held-out score (or that nothing scored it), whether this session promoted it,
 * and the actions on it. One row per artifact; the row's fields sit on an `auto-fit` grid, so the
 * same markup reads as a table row on a wide screen and as a card at 360px.
 */
import { useState, type CSSProperties } from 'react';
import type { EvalMetrics } from '@builderforce/model-artifact';
import type { ModelArtifactView } from '../../client';
import { useStudioHost, useStudioRoleGate, useStudioT, type StudioFormat, type StudioTranslate } from '../../host/ModelStudioHost';
import { metricLabel } from '../timeline/metricLabels';
import { useMyModels, type ModelAction, type MyModelsState } from './useMyModels';

export interface MyModelsListProps {
  onOpenJourney?(traceId: string): void;
  /** The export's Blob threshold (default `BLOB_SAVE_MAX_BYTES`); a test drives the large-file paths with small files. */
  blobMaxBytes?: number;
}

const EVAL_KEYS: readonly (keyof EvalMetrics)[] = ['exact', 'rougeL', 'perplexity', 'judge'];

const inputStyle: CSSProperties = {
  minWidth: 0, flex: '1 1 140px', boxSizing: 'border-box', background: 'var(--bg-deep)', color: 'var(--text-primary)',
  border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '6px 10px', fontSize: '0.78rem',
};

export function baseOf(artifact: ModelArtifactView): string {
  return artifact.baseHfRepo ?? artifact.baseArtifactId ?? artifact.architecture ?? '';
}

export function evalText(artifact: ModelArtifactView, format: StudioFormat, t: StudioTranslate): string {
  const summary = artifact.manifest.metrics;
  if (!summary || !summary.scored) return t('models.notScored');
  const parts = EVAL_KEYS
    .filter((key) => typeof summary.metrics[key] === 'number')
    .map((key) => `${metricLabel(key, t)} ${format.number(summary.metrics[key]!, { maximumFractionDigits: 3 })}`);
  return parts.length > 0 ? parts.join(' · ') : t('models.notScored');
}

function Field({ label, children, mono }: { label: string; children: string; mono?: boolean }) {
  return (
    <div style={{ minWidth: 0 }}>
      <dt style={{ color: 'var(--text-muted)', fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</dt>
      <dd style={{ margin: 0, fontSize: '0.8rem', overflowWrap: 'anywhere', fontFamily: mono ? 'var(--font-mono)' : undefined }}>{children || '-'}</dd>
    </div>
  );
}

function ModelRow({ artifact, state, onOpenJourney }: { artifact: ModelArtifactView; state: MyModelsState; onOpenJourney?(traceId: string): void }) {
  const { ui, format } = useStudioHost();
  const t = useStudioT('modelStudio');
  const [slug, setSlug] = useState('');
  const promotedTo = state.promoted.get(artifact.id);
  const busyHere = state.busy?.artifactId === artifact.id ? state.busy.action : null;
  const anyBusy = state.busy !== null;
  const label = (action: ModelAction, idle: string) => (busyHere === action ? t('models.working') : t(idle));
  // Evaluate, Register and the job notebook are Developer actions (the server's requireRole): ONE
  // gate for all three — a viewer sees them disabled with the role sentence, never hidden.
  const developerGate = useStudioRoleGate('developer');

  return (
    <li data-artifact={artifact.id} style={{ border: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', borderRadius: 'var(--radius-lg)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 10 }}>
        <Field label={t('models.column.format')}>{artifact.format}</Field>
        <Field label={t('models.column.base')} mono>{baseOf(artifact)}</Field>
        <Field label={t('models.column.eval')}>{evalText(artifact, format, t)}</Field>
        <Field label={t('models.column.created')}>{format.dateTime(artifact.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</Field>
        <Field label={t('models.column.status')}>{promotedTo ? t('models.promoted', { slug: promotedTo }) : t('models.notPromoted')}</Field>
      </dl>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <ui.Button
          size="sm"
          variant="secondary"
          disabled={anyBusy || !artifact.sourceDatasetId || !developerGate.allowed}
          title={developerGate.hint ?? (artifact.sourceDatasetId ? undefined : t('models.noDataset'))}
          onClick={() => void state.evaluate(artifact)}
        >
          {label('evaluate', 'models.action.evaluate')}
        </ui.Button>
        <ui.Button size="sm" variant="secondary" disabled={anyBusy || artifact.manifest.files.length === 0} onClick={() => void state.exportFiles(artifact)}>
          {label('export', 'models.action.export')}
        </ui.Button>
        {artifact.sourceJobId && (
          <ui.Button size="sm" variant="secondary" disabled={anyBusy || !developerGate.allowed} title={developerGate.hint} onClick={() => void state.notebook(artifact)}>
            {label('notebook', 'models.action.notebook')}
          </ui.Button>
        )}
        {onOpenJourney && artifact.traceId && (
          <ui.Button size="sm" variant="ghost" onClick={() => onOpenJourney(artifact.traceId!)}>{t('models.action.viewPipeline')}</ui.Button>
        )}
      </div>

      <form
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
        onSubmit={(e) => { e.preventDefault(); if (developerGate.allowed && slug.trim()) void state.register(artifact, slug.trim()); }}
      >
        <input
          aria-label={t('models.slugLabel')}
          placeholder={t('models.slugPlaceholder')}
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          disabled={!developerGate.allowed}
          title={developerGate.hint}
          style={inputStyle}
        />
        <ui.Button size="sm" variant="primary" type="submit" disabled={anyBusy || !slug.trim() || !developerGate.allowed} title={developerGate.hint}>
          {label('register', 'models.action.register')}
        </ui.Button>
      </form>
    </li>
  );
}

export function MyModelsList({ onOpenJourney, blobMaxBytes }: MyModelsListProps) {
  const { ui } = useStudioHost();
  const t = useStudioT('modelStudio');
  const state = useMyModels(blobMaxBytes === undefined ? {} : { blobMaxBytes });

  return (
    <section aria-labelledby="ms-models-title" style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 'clamp(12px, 3vw, 20px)', color: 'var(--text-primary)', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <h2 id="ms-models-title" style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>{t('models.title')}</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.8rem', lineHeight: 1.5 }}>{t('models.intro')}</p>
        </div>
        <ui.Button size="sm" variant="ghost" onClick={state.reload} disabled={state.loading}>{t('models.refresh')}</ui.Button>
      </div>

      {state.error !== null && (
        <div role="alert" style={{ borderLeft: '3px solid var(--error)', background: 'var(--bg-elevated)', color: 'var(--error-text)', padding: '8px 12px', borderRadius: 'var(--radius-md)', fontSize: '0.78rem' }}>
          {state.error || t('models.error')}
        </div>
      )}
      {state.loading && <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>{t('common.loading')}</p>}
      {!state.loading && state.artifacts.length === 0 && state.error === null && (
        <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>{t('models.empty')}</p>
      )}

      {state.artifacts.length > 0 && (
        <ul aria-label={t('models.title')} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {state.artifacts.map((artifact) => <ModelRow key={artifact.id} artifact={artifact} state={state} onOpenJourney={onOpenJourney} />)}
        </ul>
      )}
    </section>
  );
}
