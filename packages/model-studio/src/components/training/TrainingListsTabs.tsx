/** The training panel's Datasets and Jobs tabs: what has been generated, and every job with its progress and evaluation. */
import { useStudioHost, useStudioRoleGate, useStudioT } from '../../host/ModelStudioHost';
import type { StudioBadgeTone } from '../../host/uiKit';
import type { Dataset, TrainingJob } from '../../types';

const DATASET_TONE: Record<string, StudioBadgeTone> = { ready: 'success', generating: 'info', error: 'danger' };
const JOB_TONE: Record<TrainingJob['status'], StudioBadgeTone> = {
  pending: 'neutral',
  running: 'info',
  completed: 'success',
  failed: 'danger',
  cancelled: 'warning',
};

const CARD = { background: 'var(--surface-raised)', border: '1px solid var(--border-subtle)' } as const;
const MUTED = { color: 'var(--text-secondary)' } as const;

function EmptyList({ text }: { text: string }) {
  return <div className="text-center text-xs py-6" style={MUTED}>{text}</div>;
}

export function DatasetsTab({ datasets }: { datasets: Dataset[] }) {
  const t = useStudioT('aiTraining');
  const { Badge } = useStudioHost().ui;
  return (
    <div className="p-3 space-y-2">
      <div className="text-xs mb-2" style={MUTED}>{t('datasetsCount', { count: datasets.length })}</div>
      {datasets.length === 0 && <EmptyList text={t('noDatasets')} />}
      {datasets.map((d) => (
        <div key={d.id} className="rounded p-2 space-y-1" style={CARD}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-xs min-w-0 truncate">{d.name}</span>
            <Badge tone={DATASET_TONE[d.status] ?? 'neutral'}>{d.status}</Badge>
          </div>
          <div className="text-xs break-words" style={MUTED}>{d.capability_prompt}</div>
          <div className="text-xs" style={MUTED}>{t('examples', { count: d.example_count })}</div>
        </div>
      ))}
    </div>
  );
}

function percent(value: number | null | undefined): string {
  return `${((value ?? 0) * 100).toFixed(0)}%`;
}

export function JobsTab({ jobs, onEvaluate }: { jobs: TrainingJob[]; onEvaluate: (jobId: string) => void }) {
  const t = useStudioT('aiTraining');
  const { Badge, Button } = useStudioHost().ui;
  // Evaluating a job is a Developer action: a viewer sees it disabled with the role sentence, never hidden.
  const developerGate = useStudioRoleGate('developer');
  return (
    <div className="p-3 space-y-2">
      <div className="text-xs mb-2" style={MUTED}>{t('jobsCount', { count: jobs.length })}</div>
      {jobs.length === 0 && <EmptyList text={t('noJobs')} />}
      {jobs.map((job) => (
        <div key={job.id} className="rounded p-2 space-y-1" style={CARD}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-xs min-w-0 truncate">{job.base_model}</span>
            <Badge tone={JOB_TONE[job.status] ?? 'neutral'} className="shrink-0">{job.status}</Badge>
          </div>
          {(job.method || job.executor) && (
            <div className="text-xs" style={MUTED}>{t('jobTarget', { method: job.method ?? 'lora', executor: job.executor ?? 'browser-webgpu' })}</div>
          )}
          <div className="text-xs" style={MUTED}>
            {t('epochProgress', { current: job.current_epoch, total: job.epochs })}
            {job.current_loss != null && ` — ${t('lossValue', { loss: job.current_loss.toFixed(4) })}`}
          </div>
          <div className="text-xs" style={MUTED}>{t('jobParams', { rank: job.lora_rank, lr: job.learning_rate, bs: job.batch_size })}</div>
          {job.status === 'completed' && (
            <Button type="button" size="sm" disabled={!developerGate.allowed} title={developerGate.hint} onClick={() => onEvaluate(job.id)}>
              {job.eval_score != null ? t('reEvaluate') : t('evaluate')}
            </Button>
          )}
          {job.eval_score != null && (
            <div className="mt-1 rounded p-1.5 space-y-0.5 text-xs" style={{ background: 'var(--surface-sunken)', border: '1px solid var(--border-subtle)' }}>
              <div className="flex items-center justify-between"><span style={MUTED}>{t('evalScoreLabel')}</span><span className="font-semibold tabular-nums">{percent(job.eval_score)}</span></div>
              <div className="flex items-center justify-between"><span style={MUTED}>{t('evalCodeLabel')}</span><span className="tabular-nums">{percent(job.eval_code_correctness)}</span></div>
              <div className="flex items-center justify-between"><span style={MUTED}>{t('evalReasoningLabel')}</span><span className="tabular-nums">{percent(job.eval_reasoning_quality)}</span></div>
              <div className="flex items-center justify-between"><span style={MUTED}>{t('evalHallucinationLabel')}</span><span className="tabular-nums">{percent(job.eval_hallucination_rate)}</span></div>
              {job.eval_details && <div className="pt-0.5 leading-snug" style={MUTED}>{job.eval_details}</div>}
            </div>
          )}
          {job.error_message && <div className="text-xs mt-1 break-words" style={{ color: 'var(--error-text)' }}>{job.error_message}</div>}
        </div>
      ))}
    </div>
  );
}
