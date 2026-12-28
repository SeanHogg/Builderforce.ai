import { useCallback, useEffect, useRef, useState } from 'react';
import { useStudioHost, useStudioRoleGate, useStudioT } from '../../host/ModelStudioHost';
import type { Dataset, TrainingConfig, TrainingJob } from '../../types';
import {
  compatibleRun, notebookAvailable, pinnedBase, readReport, reportLimit, target, validSettings,
  type OptimizationReport, type Phase,
} from '../../engine/optimization';
import { DEFAULT_CONFIG, trainingPermission } from '../training/trainingDefaults';
import { saveTrainingNotebook } from '../training/saveTrainingNotebook';

const initial: TrainingConfig = { ...DEFAULT_CONFIG, baseModel: '' };

export function useOptimization(projectId: string | number, datasetsVersion: number) {
  const { client, files, errorText } = useStudioHost();
  const t = useStudioT('modelStudio.optimize');
  const role = useStudioRoleGate('developer');
  const [phase, setPhase] = useState<Phase>('base');
  const [config, setConfig] = useState(initial);
  const [revision, setRevision] = useState('');
  const [datasetId, setDatasetId] = useState('');
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [selected, select] = useState('');
  const [report, setReport] = useState<OptimizationReport | null>(null);
  const [source, setSource] = useState<'trace' | 'file'>('trace');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const selectedRef = useRef('');
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const reload = useCallback(() => setRefresh(n => n + 1), []);
  useEffect(() => {
    if (lock.current) return;
    let active = true;
    setLoading(true);
    setError('');
    void Promise.all([client.listDatasets(projectId), client.listTrainingJobs(projectId)]).then(([data, runs]) => {
      if (!active || lock.current) return;
      setDatasets(data.filter(d => String(d.project_id) === String(projectId) && d.status === 'ready'));
      const visible = runs.filter(j => compatibleRun(j, projectId));
      setJobs(visible);
      if (selectedRef.current && !visible.some(j => j.id === selectedRef.current)) {
        selectedRef.current = '';
        select('');
        setReport(null);
        setPhase('base');
        setError(t('unavailable'));
      }
    }).catch(e => {
      if (active) {
        setDatasets([]);
        setError(errorText(e) || t('unavailable'));
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [client, projectId, datasetsVersion, refresh, errorText, t]);

  const job = jobs.find(j => j.id === selected);
  const data = datasets.find(d => d.id === datasetId);
  const permitted = !!data && data.example_count >= 2 && trainingPermission(data).allowed;
  const baseReady = pinnedBase(config.baseModel, revision);
  const canRun = role.allowed && notebookAvailable && permitted && baseReady && validSettings(config);
  const blocked = loading || busy;

  useEffect(() => {
    if (!report || !job) return;
    if (job.status !== 'completed' || job.id !== report.jobId || job.dataset_id !== report.datasetId ||
        job.base_model !== report.baseRepo + '@' + report.baseRevision ||
        (report.evidence && job.output_artifact_id !== report.evidence.artifactId)) {
      setReport(null);
      setPhase('run');
      setError(t('unavailable'));
    }
  }, [job, report, t]);

  function choose(next?: TrainingJob) {
    setError('');
    setReport(null);
    selectedRef.current = next?.id ?? '';
    select(selectedRef.current);
    setPhase(next ? 'run' : 'base');
    if (next) {
      const [repo, rev] = next.base_model.split('@');
      setConfig({ ...initial, baseModel: repo!, epochs: next.epochs, loraRank: next.lora_rank,
        batchSize: next.batch_size, learningRate: next.learning_rate });
      setRevision(rev!);
      setDatasetId(next.dataset_id!);
    }
  }

  useEffect(() => {
    if (!job?.trace_id || job.status !== 'completed' || report) return;
    let active = true;
    void client.journeySpans(job.trace_id).then(spans => {
      for (const span of spans) {
        if (!active || span.kind !== 'own_model.train' || span.error || span.traceId !== job.trace_id) continue;
        const json = span.attributes?.optimizationV1;
        const tail = span.attributes?.optimizationV1Tail ?? '';
        const found = typeof json === 'string' && typeof tail === 'string' && readReport(json + tail, job);
        if (found) {
          setReport(found);
          setSource('trace');
          setPhase('compare');
          return;
        }
      }
    }).catch(() => { /* A notebook also produces a local report for offline review. */ });
    return () => { active = false; };
  }, [job, client, report]);

  async function perform(action: () => Promise<void>) {
    if (lock.current || blocked) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (e) { if (mounted.current) setError(errorText(e) || t('unavailable')); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }

  function download() {
    if (!canRun || (job && job.status !== 'pending')) return;
    void perform(async () => {
      let run = job;
      if (!run) {
        const { baseModel, loraRank, epochs, learningRate, batchSize } = config;
        run = await client.createTrainingJob({ ...target, projectId, datasetId, baseModel,
          baseRevision: revision, loraRank, epochs, learningRate, batchSize });
        if (!mounted.current) return;
        if (!compatibleRun(run, projectId) || run.base_model !== baseModel + '@' + revision ||
            run.dataset_id !== datasetId || run.status !== 'pending') {
          setError(t('unavailable'));
          return;
        }
        // Record the job before saving. A cancelled picker or failed transfer must not create a second job.
        const created = run;
        setJobs(list => [created, ...list.filter(j => j.id !== created.id)]);
        choose(run);
      }
      await saveTrainingNotebook(client, files, run.id, [], { active: () => mounted.current, unavailable: t('unavailable') });
    });
  }

  function saveReport() {
    if (!report) return;
    const { evidence, ...details } = report;
    const json = JSON.stringify({ ...details, ...evidence }, null, 2);
    void perform(async () => { await files.saveBlob(new Blob([json], { type: 'application/json' }), 'optimization.json'); });
  }

  function importFile(file: File) {
    if (!job || job.status !== 'completed') return;
    void perform(async () => {
      const found = file.size <= reportLimit && readReport(await file.text(), job);
      if (!found) { setError(t('invalidReport')); return; }
      setReport(found);
      setSource('file');
      setPhase('compare');
    });
  }

  return { phase, setPhase, config, setConfig, revision, setRevision, datasetId, setDatasetId,
    datasets, jobs, job, data, permitted, role, canRun, baseReady, blocked, loading, error, report,
    source, reload, choose, download, importFile, saveReport };
}
