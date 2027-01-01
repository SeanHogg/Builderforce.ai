import { Progress } from './Progress';
import { ContainerPanel } from './ContainerPanel';
import { EvidencePanel } from './EvidencePanel';
import { useState, useRef, type CSSProperties } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import { notebookAvailable, statusKeys, validSettings, type Phase } from '../../engine/optimization';
import { TrainingParamsGrid } from '../training/TrainingParamsGrid';
import { OptimizationResults } from './OptimizationResults';
import { useOptimization } from './useOptimization';

interface Props {
  projectId: number | string;
  datasetsVersion: number;
  openDatasets(): void;
  openModels(): void;
  openExport?(): void;
  openJourney(traceId: string): void;
}

const row: CSSProperties = { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' };
const hint: CSSProperties = { fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.55 };
const field: CSSProperties = { width: '100%', minWidth: 0, fontFamily: 'monospace' };

type Experiment = ReturnType<typeof useOptimization>;

function Setup({ state, openDatasets }: { state: Experiment; openDatasets: Props['openDatasets'] }) {
  const t = useStudioT('modelStudio.optimize');
  const training = useStudioT('aiTraining');
  const { ui: { Button, Select, LabelField }, format } = useStudioHost();
  const { phase, config, job, blocked } = state;
  return (
    <>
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
        <Button size="sm" variant="secondary" onClick={openDatasets}>{t('build')}</Button>
      </>}
      {(phase === 'plan' || job) && <div style={hint}>
        <p>{config.baseModel}@{state.revision}</p>
        <p>{state.data?.name ?? state.datasetId} · {training('loraRank')} {format.number(config.loraRank)}</p>
      </div>}
      {phase === 'plan' && <>
        <fieldset disabled={blocked} style={{ minWidth: 0, border: 0, margin: 0, padding: 0 }}>
          <TrainingParamsGrid config={config} onConfig={state.setConfig} showRank />
        </fieldset>
        <p>{t('criteria')}</p><p>{t('policy')}</p>
        <p style={hint}>{t('privacy')}</p>
        {(!notebookAvailable || !validSettings(config) || !state.permitted) && <p role="alert">{t('invalidParams')}</p>}
      </>}
    </>
  );
}

function SaveNotebook({ state }: { state: Experiment }) {
  const t = useStudioT('modelStudio.optimize');
  const { ui: { Button } } = useStudioHost();
  return (
    <Button size="sm" variant="primary" disabled={state.blocked || !state.canRun} title={state.role.hint}
      onClick={state.download}>{t(state.job ? 'again' : 'start')}</Button>
  );
}

function Run({ state }: { state: Experiment }) {
  const t = useStudioT('modelStudio.optimize');
  const { ui: { LabelField } } = useStudioHost();
  const { job, blocked } = state;
  if (!job) return null;
  const status = statusKeys[job.status];
  return (
    <>
      <p role="status">{t(status)} · {job.id}</p>
      <p style={hint}>{t(job.status === 'failed' || job.status === 'cancelled' ? 'failed' : 'runHelp')}</p>
      {job.status === 'pending' && <><p style={hint}>{t('privacy')}</p><SaveNotebook state={state} /></>}
      {job.status === 'completed' && <LabelField label={t('pick')}>
        <input aria-label={t('pick')} type="file" accept=".json,application/json" disabled={blocked}
          onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) state.importFile(file); }} />
      </LabelField>}
    </>
  );
}

export function OptimizationPanel(props: Props) {
  const { engines, ui: { SegmentedControl } } = useStudioHost();
  const [mode, setMode] = useState<'notebook' | 'container'>('notebook');
  const t = useStudioT('modelStudio.container');
  const run = engines.runContainerTraining;
  if (!run) return <NotebookPanel {...props} />;
  return <>
    <SegmentedControl ariaLabel={t('mode')} value={mode} onChange={setMode}
      options={[{ value: 'notebook', label: t('notebook'), icon: 'knowledge' }, { value: 'container', label: t('browser'), icon: 'monitor' }]} />
    {mode === 'container' ? <ContainerPanel key={props.projectId} projectId={props.projectId} run={run} /> : <NotebookPanel {...props} />}
  </>;
}

function NotebookPanel(props: Props) {
  const t = useStudioT('modelStudio.optimize');
  const studio = useStudioT('modelStudio');
  const { ui: { Button, Select } } = useStudioHost();
  const state = useOptimization(props.projectId, props.datasetsVersion);
  const { phase, setPhase, job, blocked, report, role } = state;
  const currentPhase = useRef(phase);
  currentPhase.current = phase;
  function datasetBuilt(id: string) {
    if (currentPhase.current === 'data') state.setDatasetId(current => current === state.datasetId ? id : current);
    state.reload();
  }
  const next = (to: Phase, enabled: boolean) => (
    <Button size="sm" variant="primary" disabled={blocked || !enabled} onClick={() => setPhase(to)}>{t('next')}</Button>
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
        <Setup state={state} openDatasets={props.openDatasets} />
        <div hidden={phase !== 'data'}><EvidencePanel projectId={props.projectId} onBuilt={datasetBuilt} /></div>
        {phase === 'run' && <Run state={state} />}
        {phase === 'compare' && report && <OptimizationResults report={report} source={state.source} />}
        {phase === 'compare' && report?.evidence && next('decision', true)}
        {phase === 'decision' && report?.evidence && <>
          <OptimizationResults report={report} source={state.source} />
          <p>{t('policy')}</p>
          <dl>
            <dt>{t('knowledgeHash')}</dt><dd>{report.evidence.knowledgeDigest}</dd>
            <dt>{t('evalHash')}</dt><dd>{report.evidence.evalDigest}</dd>
            <dt>{t('adapterHash')} · {report.evidence.artifactId}</dt><dd>{report.evidence.artifactDigest}</dd>
          </dl>
          <p style={hint}>{t('feedback')}</p>
          <div style={row}>
            <Button variant="ghost" size="sm" onClick={() => setPhase('compare')}>{t('back')}</Button>
            <Button variant="secondary" size="sm" disabled={blocked} onClick={state.saveReport}>{t('save')}</Button>
            {props.openExport && <Button variant="secondary" size="sm" onClick={props.openExport}>{t('exportModel')}</Button>}
          </div>
        </>}
        <div style={{ ...row, justifyContent: 'space-between' }}>
          {phase === 'data' || phase === 'plan'
            ? <Button variant="ghost" size="sm" disabled={blocked} onClick={() => setPhase(phase === 'data' ? 'base' : 'data')}>{t('back')}</Button>
            : null}
          {phase === 'base' && next('data', state.baseReady)}
          {phase === 'data' && next('plan', state.permitted)}
          {phase === 'plan' && <SaveNotebook state={state} />}
          {job?.trace_id && <Button variant="secondary" size="sm" onClick={() => props.openJourney(job.trace_id!)}>{t('timeline')}</Button>}
          {job && <Button size="sm" variant="secondary" disabled={blocked} onClick={() => state.choose()}>{t('repeat')}</Button>}
          {phase === 'compare' && <Button variant="primary" size="sm" onClick={props.openModels}>{t('models')}</Button>}
        </div>
        {!role.allowed && <p style={hint}>{role.hint}</p>}
      </div>
    </section>
  );
}
