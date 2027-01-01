import { beatsBothControls, optimizationVerdict, parseDatasetJsonl, splitOf, toDatasetJsonl, type DatasetRow } from '@builderforce/model-artifact';
import { containerLimits, validateContainerRequest, type ContainerReport, type ContainerResult, type ContainerTrainingRequest } from './containerTypes';
import { evidenceBytes, evidenceSplit } from './engineeringEvidence';

export interface LocalExperiment {
  request: ContainerTrainingRequest;
  base?: ArrayBuffer;
  splitSeed?: string;
}

async function examples(file: File) {
  if (!file.size || file.size > evidenceBytes) throw Error();
  const parsed = parseDatasetJsonl(await file.text());
  if (parsed.errors.length || !parsed.rows.length) throw Error();
  return parsed.rows;
}

/** Local files and approved examples never enter the workspace dataset API. */
export async function prepareExperiment(
  source: File | DatasetRow[], holdout: File | undefined, model: File | undefined, epochs: number,
): Promise<LocalExperiment> {
  if (model && (!model.size || model.size > containerLimits.baseBytes)) throw Error();
  const rows = Array.isArray(source) ? source : await examples(source);
  const request: ContainerTrainingRequest = { train: [], eval: [], epochs };
  let splitSeed: string | undefined;
  if (holdout) {
    request.train = rows;
    request.eval = await examples(holdout);
  } else {
    const split = evidenceSplit(rows);
    if (!split) throw Error();
    splitSeed = split.seed;
    for (const row of rows) request[splitOf(row, split.seed, split.evalRatio)].push(row);
  }
  const base = await model?.arrayBuffer();
  validateContainerRequest(request, base);
  return { request, base, splitSeed };
}

function measured(m: ContainerReport['baseline']) {
  const { peakBytes } = m;
  if (!Number.isSafeInteger(peakBytes) || !peakBytes || peakBytes < 1 ||
      !Number.isFinite(m.rougeL) || m.rougeL < 0 || m.rougeL > 1 ||
      ![m.loadMs, m.tokensPerSec, m.latencyMs].every(n => Number.isFinite(n) && n > 0)) return null;
  return { ...m, peakBytes };
}

/** Missing browser memory telemetry can never qualify an artifact. */
export function localVerdict(report: ContainerReport) {
  if (!beatsBothControls(report.candidate.rougeL, report.baseline.rougeL, report.retrieval.rougeL)) return 'qualityDrop';
  const baseline = measured(report.baseline);
  const retrieval = measured(report.retrieval);
  const candidate = measured(report.candidate);
  if (!baseline || !retrieval || !candidate) return 'incomplete';
  return optimizationVerdict({ baseline, retrieval, candidate, evalRows: report.evalRows });
}

export async function digest(data: ArrayBuffer) {
  const raw = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(raw), b => b.toString(16).padStart(2, '0')).join('');
}

/** Bind the export to the exact packages and ordered splits without saving raw examples. */
export async function comparisonFile(plan: LocalExperiment, result: ContainerResult) {
  const text = new TextEncoder();
  const rowsHash = (rows: DatasetRow[]) => digest(text.encode(toDatasetJsonl(rows)).buffer as ArrayBuffer);
  const { request, splitSeed } = plan;
  const hashes = {
    train: await rowsHash(request.train), eval: await rowsHash(request.eval),
    base: await digest(result.base), adapter: await digest(result.adapter), model: await digest(result.model),
  };
  return new Blob([JSON.stringify({
    artifactBytes: { base: result.base.byteLength, model: result.model.byteLength, adapter: result.adapter.byteLength },
    format: 'evermind-webcontainer-v1', splitSeed, hashes, report: result.report, decision: localVerdict(result.report),
  }, null, 2)], { type: 'application/json' });
}
