/**
 * What a training job produces and starts from — derived from the `@builderforce/model-artifact`
 * registry (TRAIN_METHODS, TRAIN_EXECUTORS, ARTIFACT_FORMATS), never a branch per host.
 * Pure: no I/O.
 */
import {
  TRAIN_EXECUTORS,
  TRAIN_METHODS,
  artifactFormat,
  type ArtifactFormat,
  type TrainExecutorId,
  type TrainMethod,
} from '@builderforce/model-artifact';

/** The format an executor writes for `method`: the first pair its registry row lists. */
export function defaultFormatFor(executor: TrainExecutorId, method: TrainMethod): ArtifactFormat | null {
  const entry = TRAIN_EXECUTORS.find((e) => e.id === executor);
  return entry?.supports.find((pair) => pair.method === method)?.format ?? null;
}

/**
 * The job's PRIMARY output — the artifact `output_artifact_id` points at: the format the job
 * recorded when it was created (`output_format`, 1424), else the registry default for a job
 * row from before that column.
 */
export function jobOutputFormat(job: { executor: TrainExecutorId; method: TrainMethod; outputFormat?: ArtifactFormat | null }): ArtifactFormat {
  return job.outputFormat ?? defaultFormatFor(job.executor, job.method) ?? 'evermind';
}

/**
 * Formats a job may store. With its recorded primary output: that format plus what it converts
 * or merges into (a notebook LoRA job stores its PEFT adapter, then the merged GGUF / ONNX).
 * Without one (a job from before 1424): what `method` produces, plus their conversions and merges.
 */
export function storableFormats(method: TrainMethod, outputFormat?: ArtifactFormat | null): ArtifactFormat[] {
  const produces = outputFormat ? [outputFormat] : TRAIN_METHODS.find((m) => m.id === method)?.produces ?? [];
  const out = new Set<ArtifactFormat>(produces);
  const frontier = [...produces];
  while (frontier.length > 0) {
    const next = artifactFormat(frontier.pop()!);
    for (const f of [...next.convertsTo, ...next.mergeableInto]) {
      if (!out.has(f)) {
        out.add(f);
        frontier.push(f);
      }
    }
  }
  return [...out];
}

/** A Hugging Face repo id: `owner/name`. */
const HF_REPO_RE = /^[A-Za-z0-9][\w.-]*\/[\w.-]+$/;
/** A revision: a branch, tag or commit sha. */
const HF_REVISION_RE = /^[\w./-]{1,100}$/;

export function isHfRepo(value: string): boolean {
  return HF_REPO_RE.test(value);
}

/** `owner/name[@revision]` — how a notebook job's HF base is recorded in `base_model`. */
export function formatHfBase(repo: string, revision?: string | null): string {
  return revision ? `${repo}@${revision}` : repo;
}

/** The HF base a notebook job names in `base_model`, or null when it is not one. */
export function parseHfBase(baseModel: string): { repo: string; revision: string } | null {
  const at = baseModel.lastIndexOf('@');
  const repo = at > 0 ? baseModel.slice(0, at) : baseModel;
  const revision = at > 0 ? baseModel.slice(at + 1) : 'main';
  if (!isHfRepo(repo) || !HF_REVISION_RE.test(revision)) return null;
  return { repo, revision };
}
