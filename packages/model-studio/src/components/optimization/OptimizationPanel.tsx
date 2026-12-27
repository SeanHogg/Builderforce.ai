import type { CSSProperties } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import { notebookAvailable, phases, validSettings, type Phase } from '../../engine/optimization';
import { TrainingParamsGrid } from '../training/TrainingParamsGrid';
import { OptimizationResults } from './OptimizationResults';
import { useOptimization } from './useOptimization';

interface Props {
  projectId: number | string;
  datasetsVersion: number;
  openDatasets(): void;
  openModels(): void;
  openJourney(traceId: string): void;
}

const row: CSSProperties = { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' };
const hint: CSSProperties = { fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.55 };
const field: CSSProperties = { width: '100%', minWidth: 0, fontFamily: 'monospace' };
const statusKeys = { failed: 'failure', cancelled: 'cancelled', completed: 'completed', pending: 'pending', running: 'running' } as const;

function Progress({ phase }: { phase: Phase }) {
  const t = useStudioT('modelStudio.optimize');
  const index = phases.indexOf(phase);
  return (
    <ol aria-label={t('steps')} style={{ display: 'flex', gap: 6, margin: 0, padding: 0, listStyle: 'none', flexWrap: 'wrap' }}>
      {phases.map((id, i) => (
        <li key={id} aria-current={index === i ? 'step' : undefined} style={{
          flex: '1 1 82px', paddingBlock: 8, fontSize: '0.76rem', fontWeight: index === i ? 650 : 450,
          color: index === i ? 'var(--text-primary)' : 'var(--text-secondary)',
          borderTop: '3px solid ' + (i <= index ? 'var(--coral-bright)' : 'var(--border-subtle)'),
        }}>{i < index ? '✓' : i + 1} · {t(id)}</li>
      ))}
    </ol>
  );
}

export function OptimizationPanel(props: Props) {
  const t = useStudioT('modelStudio.optimize');
  const studio = useStudioT('modelStudio');
  const training = useStudioT('aiTraining');
  const { ui: { Button, Select, LabelField }, format } = useStudioHost();
  const state = useOptimization(props.projectId, props.datasetsVersion);
  const { phase, setPhase, config, job, blocked, report, role } = state;
  const status = job && statusKeys[job.status];
  const next = (to: Phase, enabled: boolean) => (
    <Button size="sm" variant="primary" disabled={blocked || !enabled} onClick={() => setPhase(to)}>{t('next')}</Button>
  );
  const runButton = (
    <Button size="sm" variant="primary" disabled={blocked || !state.canRun} title={role.hint}
      onClick={state.download}>{t(job ? 'again' : 'start')}</Button>
  );
  return (
    <section aria-labelledby="optimization-title" style={{
      display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 16, maxWidth: 780, margin: '0 auto',
      padding: 'clamp(12px,3vw,24px)', fontSize: '0.86rem', overflowWrap: 'anywhere',
    }}>
      <header>
        <h2 id="optimization-title" style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem', marginBottom: 4 }}>{t('title')}</h2>
        <p style={hint}>{t('intro')}</p>
      </header>
      <div style={row}>
        <div style={{ flex: '1 1 210px', minWidth: 0 }}>
          <Select aria-label={t('resume')} value={job?.id ?? ''} disabled={blocked} style={{ width: '100%' }}
            onChange={e => state.choose(state.jobs.find(j => j.id === e.target.value))}>
            <option value="">{t('fresh')}</option>
            {state.jobs.map(j => (
              <option key={j.id} value={j.id}>{j.base_model.split('@')[0]} · {t(statusKeys[j.status])} · {j.id}</option>
            ))}
          </Select>
        </div>
        <Button size="sm" variant="secondary" disabled={blocked} onClick={state.reload}>{t('refresh')}</Button>
      </div>
      <Progress phase={phase} />
      {state.loading && <p role="status">{studio('common.loading')}</p>}
      {state.error && <p role="alert" style={{ color: 'var(--error-text)' }}>{state.error}</p>}
      <div style={{ display: 'grid', gap: 14, minWidth: 0, padding: 16, border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'var(--surface-raised)' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 600 }}>{t(phase)}</h3>
        {phase === 'base' && <>
          <LabelField label={t('repo')}>
            <input className="ui-input" style={field} aria-label={t('repo')} autoComplete="off" spellCheck={false}
              value={config.baseModel} placeholder={t('example')} onChange={e => state.setConfig({ ...config, baseModel: e.target.value.trim() })} />
          </LabelField>
          <LabelField label={t('revision')}>
            <input className="ui-input" style={field} aria-label={t('revision')} autoComplete="off" spellCheck={false}
              value={state.revision} onChange={e => state.setRevision(e.target.value.trim().toLowerCase())} />
          </LabelField>
          <p style={hint}>{t('pin')}</p>
        </>}
        {phase === 'data' && <>
          <LabelField label={t('dataset')}>
            <Select value={state.datasetId} aria-label={t('dataset')} onChange={e => state.setDatasetId(e.target.value)}>
              <option value="">{t('choose')}</option>
              {state.datasets.map(d => <option key={d.id} value={d.id}>{training('datasetOption', { name: d.name, count: d.example_count })}</option>)}
            </Select>
          </LabelField>
          <p style={hint}>{t('dataHelp')}</p>
          {state.datasetId && !state.permitted && <p role="alert">{t('denied')}</p>}
          <Button size="sm" variant="secondary" onClick={props.openDatasets}>{t('build')}</Button>
        </>}
        {(phase === 'plan' || job) && <div style={hint}>
          <p>{config.baseModel}@{state.revision}</p>
          <p>{state.data?.name ?? state.datasetId} · {training('loraRank')} {format.number(config.loraRank)}</p>
        </div>}
        {phase === 'plan' && <>
          <fieldset disabled={blocked} style={{ minWidth: 0, border: 0, margin: 0, padding: 0 }}>
            <TrainingParamsGrid config={config} onConfig={state.setConfig} showRank />
          </fieldset>
          <p>{t('criteria')}</p>
          <p style={hint}>{t('privacy')}</p>
          {(!notebookAvailable || !validSettings(config) || !state.permitted) && <p role="alert">{t('invalidParams')}</p>}
        </>}
        {phase === 'run' && job && status && <>
          <p role="status">{t(status)} · {job.id}</p>
          <p style={hint}>{t(job.status === 'failed' || job.status === 'cancelled' ? 'failed' : 'runHelp')}</p>
          {job.status === 'pending' && <><p style={hint}>{t('privacy')}</p>{runButton}</>}
          {job.status === 'completed' && <LabelField label={t('pick')}>
            <input aria-label={t('pick')} type="file" accept=".json,application/json" disabled={blocked}
              onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) state.importFile(file); }} />
          </LabelField>}
        </>}
        {phase === 'compare' && report && <OptimizationResults report={report} source={state.source} />}
        <div style={{ ...row, justifyContent: 'space-between' }}>
          {phase === 'data' || phase === 'plan'
            ? <Button variant="ghost" size="sm" disabled={blocked} onClick={() => setPhase(phase === 'data' ? 'base' : 'data')}>{t('back')}</Button>
            : null}
          {phase === 'base' && next('data', state.baseReady)}
          {phase === 'data' && next('plan', state.permitted)}
          {phase === 'plan' && runButton}
          {job?.trace_id && <Button variant="secondary" size="sm" onClick={() => props.openJourney(job.trace_id!)}>{t('timeline')}</Button>}
          {job && <Button size="sm" variant="secondary" disabled={blocked} onClick={() => state.choose()}>{t('repeat')}</Button>}
          {phase === 'compare' && <Button variant="primary" size="sm" onClick={props.openModels}>{t('models')}</Button>}
        </div>
        {!role.allowed && <p style={hint}>{role.hint}</p>}
      </div>
    </section>
  );
}
