/**
 * FinetuneStudioPanel — the overview of the `finetune` project modality. Moved from
 * `frontend/src/components` (UP-G006).
 *
 * The `finetune` modality is the CLASSIC pipeline: design a dataset, train a LoRA
 * adapter in-browser (WebGPU), benchmark it, then publish and export it. It is
 * deliberately separate from the `evermind` modality (the living, self-teaching
 * model) — this panel never touches the Evermind teach console or Knowledge Map.
 *
 * It orients the user through build → train → benchmark → publish → export and
 * surfaces live project state, then hands off to the Train / Publish destinations
 * through `onGoToTab` rather than re-implementing them. Reads real data through the
 * host's client. Self-gating per the DRY rule: the panel owns its loading/empty/error
 * states; the host only decides whether it is mounted.
 */
import { useCallback, useEffect, useState } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { Dataset, StudioProjectFile, TrainingJob } from '../../types';
import { BenchmarkPanel } from './BenchmarkPanel';
import { ModelExportPanel } from './ModelExportPanel';
import { PipelineStepCard, type PipelineStep } from './PipelineStepCard';

export type FinetuneDestination = 'files' | 'train' | 'publish';

export interface FinetuneStudioPanelProps {
  projectId: number | string;
  /** Project files — used to surface dataset-like files (.json/.jsonl) the Brain wrote. */
  files?: StudioProjectFile[];
  /** Switch to a destination — used by the pipeline CTAs to jump to Train / Publish. */
  onGoToTab?: (tab: FinetuneDestination) => void;
  /** Open a project file in the host's code view (e.g. inspect a dataset). */
  onOpenFile?: (path: string) => void;
}

/** A project file that looks like a training dataset the Brain or user produced. */
function isDatasetFile(path: string): boolean {
  return /\.(jsonl|json)$/i.test(path);
}

export function FinetuneStudioPanel({ projectId, files = [], onGoToTab, onOpenFile }: FinetuneStudioPanelProps) {
  const { client, errorText } = useStudioHost();
  const t = useStudioT('finetuneStudio');
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Either list failing is reported (the error line), never silently read as empty.
      const [ds, tj] = await Promise.all([client.listDatasets(projectId), client.listTrainingJobs(projectId)]);
      setDatasets(Array.isArray(ds) ? ds : []);
      setJobs(Array.isArray(tj) ? tj : []);
    } catch (e) {
      setError(errorText(e) || t('loadError'));
    } finally {
      setLoading(false);
    }
  }, [projectId, client, errorText, t]);

  useEffect(() => { void load(); }, [load]);

  // "Trained" = a job that produced a downloadable artifact.
  const trainedCount = jobs.filter((j) => !!j.r2_artifact_key || !!j.output_artifact_id).length;

  // Dataset-like project files (what the Brain writes via "Create file"). These live in the
  // file store, separate from the dataset API, so surface both.
  const datasetFiles = files.filter((f) => f.type === 'file' && isDatasetFile(f.path));
  const datasetTotal = datasets.length + datasetFiles.length;

  const steps: PipelineStep[] = [
    { n: 1, title: t('step1.title'), body: t('step1.body'), metric: t('step1.metric', { count: datasetTotal }), cta: { label: t('step1.cta'), tab: 'files' }, files: datasetFiles },
    { n: 2, title: t('step2.title'), body: t('step2.body'), metric: t('step2.metric', { runs: jobs.length, trained: trainedCount }), cta: { label: t('step2.cta'), tab: 'train' } },
    { n: 3, title: t('step3.title'), body: t('step3.body'), metric: t('step3.metric'), inline: { openLabel: t('step3.open'), closeLabel: t('step3.close'), render: () => <BenchmarkPanel /> } },
    { n: 4, title: t('step4.title'), body: t('step4.body'), metric: trainedCount > 0 ? t('step4.metricReady') : t('step4.metricNeedTrain'), cta: { label: t('step4.cta'), tab: 'publish' } },
    { n: 5, title: t('step5.title'), body: t('step5.body'), metric: t('step5.metric'), inline: { openLabel: t('step5.open'), closeLabel: t('step5.close'), render: () => <ModelExportPanel /> } },
  ];

  return (
    <div style={{ height: '100%', overflowY: 'auto', background: 'var(--bg-deep)', color: 'var(--text-primary)', padding: 'clamp(12px, 4vw, 24px)', boxSizing: 'border-box' }}>
      <div style={{ maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.25rem', margin: '0 0 6px' }}>{t('title')}</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', lineHeight: 1.5, marginTop: 0, marginBottom: 20 }}>{t('intro')}</p>

        {error && (
          <div
            role="alert"
            style={{
              background: 'var(--bg-elevated)', borderLeft: '3px solid var(--error)', color: 'var(--error-text)',
              borderRadius: 'var(--radius-md)', padding: '8px 12px', fontSize: '0.8rem', marginBottom: 16,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
            }}
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void load()}
              style={{ background: 'transparent', color: 'var(--error-text)', border: '1px solid var(--error)', borderRadius: 'var(--radius-sm)', padding: '2px 10px', fontSize: '0.75rem', cursor: 'pointer' }}
            >
              {t('retry')}
            </button>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {steps.map((step) => (
            <PipelineStepCard key={step.n} step={step} loading={loading} onGoToTab={onGoToTab} onOpenFile={onOpenFile} />
          ))}
        </div>

        <p style={{ color: 'var(--text-muted)', fontSize: '0.72rem', lineHeight: 1.5, marginTop: 20 }}>{t('footer')}</p>
      </div>
    </div>
  );
}
