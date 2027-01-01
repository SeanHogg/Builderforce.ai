import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { DatasetRow } from '@builderforce/model-artifact';
import type { StudioEngines } from '../../host/engines';
import { useStudioHost, useStudioRoleGate, useStudioT } from '../../host/ModelStudioHost';
import { comparisonFile, localVerdict, prepareExperiment, type LocalExperiment } from '../../engine/containerExperiment';
import { containerLimits, type ContainerResult } from '../../engine/containerTypes';
import { advise, remember, type Coaching, type TrainingCoach } from '../../engine/trainingLessons';
import type { Phase } from '../../engine/optimization';
import { EvidencePanel } from './EvidencePanel';
import { ComparisonTable } from './OptimizationResults';
import { Progress } from './Progress';

export type { TrainingCoach } from '../../engine/trainingLessons';

interface Props {
  projectId: string | number;
  coach?: TrainingCoach;
  run: NonNullable<StudioEngines['runContainerTraining']>;
}

const artifactDownloads = [
  ['base', 'base.evermind'], ['adapter', 'adapter.safetensors'], ['model', 'candidate.evermind'], ['report', 'comparison.json'],
] as const;

function Downloads({ result, plan }: { result: ContainerResult; plan: LocalExperiment }) {
  const { files, ui: { Button } } = useStudioHost();
  const t = useStudioT('modelStudio.container');
  const [failed, setFailed] = useState(false);
  async function save([key, name]: typeof artifactDownloads[number]) {
    setFailed(false);
    try {
      const blob = key === 'report' ? await comparisonFile(plan, result) : new Blob([result[key]]);
      await files.saveBlob(blob, name);
    } catch { setFailed(true); }
  }
  return <>
    <p>{t('keep')}</p>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {artifactDownloads.map(item => <Button key={item[0]} size="sm" onClick={() => save(item)}>{t(item[0])}</Button>)}
    </div>
    {failed && <p role="alert">{t('saveFailed')}</p>}
  </>;
}

/** Local execution has no project transport, upload token or registration path. */
export function ContainerPanel(props: Props) {
  return <Experiment key={JSON.stringify([props.projectId, props.coach?.id])} {...props} />;
}

function Experiment({ projectId, run, coach }: Props) {
  const t = useStudioT('modelStudio.container');
  const evidence = useStudioT('modelStudio.evidence');
  const common = useStudioT('modelStudio.optimize');
  const { ui: { Button } } = useStudioHost();
  const gate = useStudioRoleGate('developer');
  const [phase, setPhase] = useState<Phase>('base');
  const [source, setSource] = useState<File | DatasetRow[]>();
  const [holdout, setHoldout] = useState<File>();
  const [model, setModel] = useState<File>();
  const [epochs, setEpochs] = useState(2);
  const [plan, setPlan] = useState<LocalExperiment>();
  const [result, setResult] = useState<ContainerResult>();
  const [error, setError] = useState<'invalid' | 'failed' | 'stopped'>();
  const [advice, setAdvice] = useState<Coaching>();
  const [useAdvice, setUseAdvice] = useState(false);
  const [feedback, setFeedback] = useState<ReturnType<typeof remember>>();
  const [undone, setUndone] = useState(false);
  const [reading, setReading] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);

  function back(to: Phase) {
    active.current?.abort();
    active.current = null;
    setError(undefined);
    setResult(undefined);
    setFeedback(undefined);
    setUndone(false);
    setUseAdvice(false);
    setReading(false);
    if (to !== 'plan') { setAdvice(undefined); setPlan(undefined); }
    setPhase(to);
  }

  async function prepare() {
    if (!source || active.current) return;
    const task = active.current = new AbortController();
    setReading(true);
    setError(undefined);
    try {
      const next = await prepareExperiment(source, holdout, model, epochs);
      if (task.signal.aborted) return;
      const recommendation = coach && gate.allowed ? await advise(coach, projectId, next, task.signal) : undefined;
      if (task.signal.aborted) return;
      setAdvice(recommendation);
      setPlan(next);
      setPhase('plan');
    } catch {
      if (!task.signal.aborted) setError('invalid');
    } finally {
      if (active.current === task) { active.current = null; setReading(false); }
    }
  }

  async function start() {
    if (!gate.allowed || !plan || active.current) return;
    const task = active.current = new AbortController();
    setError(undefined);
    setPhase('run');
    try {
      const chosen = useAdvice && advice?.suggestion ? { ...plan, request: { ...plan.request, epochs: advice.suggestion } } : plan;
      const output = await run(chosen.request, chosen.base, task.signal);
      if (task.signal.aborted) return;
      setPlan(chosen);
      if (advice) setFeedback(remember(advice.history, chosen, output.report));
      setResult(output);
      setPhase('compare');
    } catch {
      if (!task.signal.aborted) { setError('failed'); setPhase('plan'); }
    } finally {
      if (active.current === task) active.current = null;
    }
  }

  const picker = (label: string, accept: string, choose: (file?: File) => void, selected?: File) => (
    <div>
      <label style={{ display: 'grid', gap: 6 }}>{label}
        <input type="file" accept={accept} onChange={e => choose(e.target.files?.[0])} />
      </label>
      {selected && <Button size="sm" variant="ghost" onClick={event => {
        const input = event.currentTarget.parentElement?.querySelector('input');
        if (input) input.value = '';
        choose(undefined);
      }}>
        {evidence('remove')} · {selected.name}
      </Button>}
    </div>
  );
  return (
    <section style={{ maxWidth: 780, margin: '0 auto', display: 'grid', gap: 14, padding: 16, overflowWrap: 'anywhere' }}>
      <h2>{t('title')}</h2>
      <p>{t('privacy')}</p>
      {coach && <p>{t('coachPrivacy', { coach: coach.label ?? coach.id })}</p>}
      <Progress phase={phase} local />
      <div hidden={phase !== 'base'}>
        <p>{t('seed')}</p>
        {picker(t('checkpoint'), '.evermind', setModel, model)}
        <Button size="sm" onClick={() => back('data')}>{common('next')}</Button>
      </div>
      <div hidden={phase !== 'data'}>
        <fieldset disabled={reading} style={{ minWidth: 0, border: 0, display: 'grid', gap: 12 }}>
          <p>{t('help', { train: containerLimits.train, count: containerLimits.eval, chars: containerLimits.rowChars })}</p>
          <div key={String(Array.isArray(source))}>{picker(t('examples'), '.jsonl,application/x-ndjson', setSource)}</div>
          {!coach && <EvidencePanel projectId={projectId} onLocal={rows => setSource(current => rows ?? (Array.isArray(current) ? undefined : current))} />}
          {source && <p role="status">{Array.isArray(source) ? t('approved', { count: source.length }) : source.name}</p>}
          {picker(t('holdout'), '.jsonl,application/x-ndjson', setHoldout, holdout)}
          <label>{t('epochs')}{' '}
            <input type="number" min={1} max={containerLimits.epochs} value={epochs || ''}
              onChange={e => setEpochs(Number(e.target.value))} />
          </label>
          <div>
            <Button variant="ghost" size="sm" onClick={() => back('base')}>{common('back')}</Button>
            <Button size="sm" disabled={!source} onClick={prepare}>{common('next')}</Button>
          </div>
        </fieldset>
        {coach && reading && <p role="status">{t('asking')}</p>}
      </div>
      {phase === 'plan' && plan && <>
        <p>{model?.name ?? t('fresh')} · {common('rows', { train: plan.request.train.length, count: plan.request.eval.length })}</p>
        <p>{common('policy')}</p>
        {advice && <SuggestedEpochs advice={advice} epochs={plan.request.epochs} checked={useAdvice} onChange={setUseAdvice} />}
        <Button variant="ghost" size="sm" onClick={() => back('data')}>{common('back')}</Button>
        <Button size="sm" disabled={!gate.allowed} title={gate.hint} onClick={start}>{t('train')}</Button>
        {!gate.allowed && <p>{gate.hint}</p>}
      </>}
      {phase === 'run' && <>
        <p role="status">{t('running')}</p>
        <Button size="sm" onClick={() => { back('plan'); setError('stopped'); }}>{t('stop')}</Button>
      </>}
      {result && plan && <>
        <ExperimentResult result={result}>
          {coach && <LessonFeedback feedback={feedback} undone={undone} onUndo={setUndone} clear={setFeedback} />}
        </ExperimentResult>
        {phase === 'compare' && <Button size="sm" onClick={() => setPhase('decision')}>{common('next')}</Button>}
        {phase === 'decision' && <Downloads plan={plan} result={result} />}
        <Button size="sm" variant="secondary" onClick={() => back('base')}>{common('repeat')}</Button>
      </>}
      {error && <p role="alert">{t(error)}</p>}
    </section>
  );
}

function SuggestedEpochs({ advice, epochs, checked, onChange }: {
  advice: Coaching;
  epochs: number | undefined;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const t = useStudioT('modelStudio.container');
  const { suggestion, fallback, history } = advice;
  if (!suggestion) return <p role="status">{t('exhausted')}</p>;
  if (suggestion < 0) return null;
  return <>
    <p role="status">{t(fallback ? 'fallback' : 'suggestion', { epochs: suggestion, runs: history.rows.length })}</p>
    <label>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      {t('applySuggestion', { epochs: suggestion })}
    </label>
    <p>{t('epochs')} · {checked ? suggestion : epochs}</p>
  </>;
}

function LessonFeedback({ feedback, undone, onUndo, clear }: {
  feedback: ReturnType<typeof remember>;
  undone: boolean;
  onUndo: (success: boolean) => void;
  clear: (value: undefined) => void;
}) {
  const t = useStudioT('modelStudio.container');
  const { ui: { Button } } = useStudioHost();
  if (undone) return <p role="status">{t('undone')}</p>;
  if (!feedback) return <p role="status">{t('notSaved')}</p>;
  return <>
    <p role="status">{feedback.next ? t(feedback.regressed ? 'regressed' : 'learned', { epochs: feedback.next }) : t('exhausted')}</p>
    <Button size="sm" variant="ghost" onClick={() => {
      onUndo(feedback.undo());
      clear(undefined);
    }}>{t('undoLesson')}</Button>
  </>;
}

function ExperimentResult({ result, children }: { result: ContainerResult; children: ReactNode }) {
  const t = useStudioT('modelStudio.container');
  const common = useStudioT('modelStudio.optimize');
  const { format } = useStudioHost();
  const { report } = result;
  const decision = localVerdict(report);
  return <>
    <p>{common('rows', { train: report.trainRows, count: report.evalRows })}</p>
    <p>{t('steps', { count: report.training.steps, params: format.number(report.trainableParams) })}</p>
    <ComparisonTable {...report} />
    {children}
    {report.sampledPeakAgentBytes !== undefined && (
      <p>{t('agentMemory', { bytes: format.number(report.sampledPeakAgentBytes) })}</p>
    )}
    <p role="status">{decision === 'incomplete' ? t('incomplete') : common(decision === 'qualityDrop' ? 'noGain' : decision)}</p>
    {decision === 'qualityDrop' && !report.candidate.peakBytes && <p>{t('incomplete')}</p>}
  </>;
}
