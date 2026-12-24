/**
 * The training job's target: method × executor × format (registry data from
 * `@builderforce/model-artifact`), the Hugging Face base a notebook trains, and the ONE
 * job-creation call every executor goes through. A base too large for the browser makes
 * the browser executor unavailable, so the choice falls to the notebook rather than failing.
 */
import { useCallback, useMemo, useState } from 'react';
import type { ArtifactFormat, TrainExecutorId } from '@builderforce/model-artifact';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { NotebookOutput } from '../../client';
import type { TrainingJob } from '../../types';
import { StudioError } from '../../studioError';
import { DEFAULT_BROWSER_METHOD, type BrowserTrainMethod } from '../../engine/browserRungs';
import { checkTarget, executorChoices, resolveExecutor, resolveFormat, type ExecutorChoice, type TargetRefusal } from '../../engine/trainTargets';

/** The server's 422 refusal codes (a superset of the registry's own refusals), each with its translated explanation. */
export const REFUSAL_KEYS = {
  'method-cannot-produce-format': 'refusalMethodCannotProduceFormat',
  'no-executor': 'refusalNoExecutor',
  'executor-disabled': 'refusalExecutorDisabled',
  'executor-unsupported': 'refusalExecutorUnsupported',
  base_not_found: 'refusalBaseNotFound',
  base_format_mismatch: 'refusalBaseFormatMismatch',
  base_hf_repo_required: 'refusalBaseHfRepoRequired',
} as const;

type RefusalCode = keyof typeof REFUSAL_KEYS;

const isRefusalCode = (code: unknown): code is RefusalCode =>
  typeof code === 'string' && Object.prototype.hasOwnProperty.call(REFUSAL_KEYS, code);

/**
 * The server's refusal code on a 422, read structurally: the host's transport throws its own
 * request-error class (the web's `ApiRequestError`), which carries `status` and `code`.
 */
function refusalCodeOf(error: unknown): RefusalCode | null {
  if (typeof error !== 'object' || error === null) return null;
  const { status, code } = error as { status?: unknown; code?: unknown };
  return status === 422 && isRefusalCode(code) ? code : null;
}

/** The hyper-parameters every job carries, whichever executor runs it. */
export interface TrainingJobBasics {
  projectId: number | string;
  datasetId?: string;
  /** The browser base (a `SUPPORTED_MODELS` id); the notebook uses the Hugging Face repo instead. */
  baseModel: string;
  loraRank: number;
  epochs: number;
  batchSize: number;
  learningRate: number;
}

export function useTrainingJobSetup({ browserFits }: { browserFits: boolean }) {
  const t = useStudioT('aiTraining');
  const { client, files, errorText } = useStudioHost();
  const [method, setMethod] = useState<BrowserTrainMethod>(DEFAULT_BROWSER_METHOD);
  const [wantedExecutor, setExecutor] = useState<TrainExecutorId>('browser-webgpu');
  const [wantedFormat, setFormat] = useState<ArtifactFormat | null>(null);
  const [hfRepo, setHfRepo] = useState('');

  const choices: ExecutorChoice[] = useMemo(() => executorChoices(method, { browserFits }), [method, browserFits]);
  const selected = resolveExecutor(choices, wantedExecutor);
  const executor = selected?.id ?? null;
  const format = selected ? resolveFormat(selected, wantedFormat) : null;
  const target = selected && format ? checkTarget(method, format, selected.id) : null;
  const refusal: TargetRefusal | null = target && !target.ok ? target.reason : selected ? null : 'no-executor';
  const needsHfRepo = executor === 'notebook';
  const ready = !refusal && (!needsHfRepo || hfRepo.trim().length > 0);

  /** The translated reason a request was refused, or the error itself. */
  const describeFailure = useCallback((error: unknown): string => {
    const code = refusalCodeOf(error);
    if (code) return t(REFUSAL_KEYS[code]);
    // A coded Studio failure (e.g. a Viewer's `roleRequired`) reads through the catalogs, never as its code.
    if (error instanceof StudioError) return errorText(error);
    return error instanceof Error ? error.message : t('errUnknown');
  }, [t, errorText]);

  const createJob = useCallback(async (basics: TrainingJobBasics): Promise<TrainingJob> => {
    if (!executor || !format) throw new Error(t('refusalNoExecutor'));
    return client.createTrainingJob({
      ...basics,
      baseModel: executor === 'notebook' ? hfRepo.trim() : basics.baseModel,
      method,
      executor,
      format,
    });
  }, [client, executor, format, hfRepo, method, t]);

  /** The notebook executor: create the job, then save its generated Kaggle/Colab notebook under the server name. */
  const exportNotebook = useCallback(async (basics: TrainingJobBasics, outputs: readonly NotebookOutput[]): Promise<TrainingJob> => {
    const job = await createJob(basics);
    const res = await client.trainingNotebook(job.id, outputs);
    await files.saveBlob(await res.blob(), files.filenameFromResponse(res, `training-${job.id}.ipynb`));
    return job;
  }, [client, createJob, files]);

  return {
    method, setMethod,
    executor, setExecutor,
    format, setFormat,
    choices, refusal, ready,
    hfRepo, setHfRepo, needsHfRepo,
    createJob, exportNotebook, describeFailure,
  };
}

export type TrainingJobSetup = ReturnType<typeof useTrainingJobSetup>;
