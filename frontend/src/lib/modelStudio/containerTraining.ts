import {
  containerLimits, validateContainerRequest, type ContainerMeasurements, type ContainerReport,
  type ContainerResult, type ContainerTrainingRequest,
} from '@builderforce/model-studio';
import { startTrainingMemory } from './containerMemory';

const deadlineMs = 15 * 60_000;
const aborted = () => new DOMException('AbortError', 'AbortError');

// Explicit data projection keeps source identifiers, dataset metadata and user
// code outside the training process, even when the caller hands us wider rows.
function trainingData({ train, eval: heldOut, epochs }: ContainerTrainingRequest) {
  const example = ({ instruction, input, output }: ContainerTrainingRequest['train'][number]) => ({
    instruction, ...(input !== undefined ? { input } : {}), output,
  });
  return { train: train.map(example), eval: heldOut.map(example), epochs };
}

const record = (value: unknown) => !!value && typeof value === 'object' && !Array.isArray(value);
const positive = (value: number) => Number.isFinite(value) && value > 0 && value <= Number.MAX_SAFE_INTEGER;
const count = (value: number) => Number.isSafeInteger(value) && value > 0;
const seed = (value: number | null) => value !== null && Number.isSafeInteger(value) && value >= 0 && value <= 0xffff_ffff;

function measurements(item: ContainerMeasurements) {
  return record(item) && positive(item.loadMs) && positive(item.latencyMs)
    && positive(item.tokensPerSec)
    && Number.isFinite(item.rougeL) && item.rougeL >= 0 && item.rougeL <= 1
    && (item.peakBytes === undefined || count(item.peakBytes));
}

function trained(run: ContainerReport['training'], epochs: number) {
  return record(run) && run.cancelled === false && run.epochs === epochs
    && count(run.steps) && run.steps >= epochs && count(run.tokens) && run.tokens >= run.steps
    && positive(run.tokensPerSec) && positive(run.wallMs)
    && run.finalLoss !== undefined && Number.isFinite(run.finalLoss) && run.finalLoss >= 0 && run.finalLoss <= Number.MAX_SAFE_INTEGER
    && (run.peakMemoryBytes === undefined || count(run.peakMemoryBytes));
}

function completeReport(report: ContainerReport, input: ContainerTrainingRequest, imported: boolean) {
  return record(report) && report.version === 1 && report.device === 'cpu'
    && report.baseKind === (imported ? 'imported' : 'seeded')
    && (imported ? report.seed === null : seed(report.seed)) && seed(report.adapterSeed)
    && count(report.rank) && positive(report.alpha) && positive(report.learningRate)
    && count(report.baseParams) && count(report.trainableParams)
    && report.trainRows === input.train.length && report.evalRows === input.eval.length
    && (report.sampledPeakAgentBytes === undefined || count(report.sampledPeakAgentBytes))
    && trained(report.training, input.epochs ?? 2)
    && [report.baseline, report.retrieval, report.candidate].every(measurements);
}

function complete(result: ContainerResult | undefined, input: ContainerTrainingRequest, imported: boolean): result is ContainerResult {
  return !!result && record(result) && completeReport(result.report, input, imported)
    && [result.base, result.model, result.adapter].every(bytes =>
      bytes instanceof ArrayBuffer && bytes.byteLength > 0 && bytes.byteLength <= containerLimits.baseBytes);
}

/** Each run has a private, disposable WebContainer. No workspace mount or preview lease. */
export async function runContainerTraining(
  request: ContainerTrainingRequest, base: ArrayBuffer | undefined, signal: AbortSignal,
  createWorker: () => Worker = () => new Worker('/workers/model-training.js'),
): Promise<ContainerResult> {
  if (signal.aborted) throw aborted();
  validateContainerRequest(request, base);
  const input = trainingData(request);
  const worker = createWorker();
  const memory = startTrainingMemory();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  try {
    return await new Promise<ContainerResult>((resolve, reject) => {
      cancel = () => reject(aborted());
      signal.addEventListener('abort', cancel, { once: true });
      timer = setTimeout(() => reject(new DOMException('TimeoutError', 'TimeoutError')), deadlineMs);
      const fail = () => reject(new Error('containerTrainingFailed'));
      worker.onmessageerror = fail;
      worker.onerror = event => {
        event.preventDefault();
        fail();
      };
      worker.onmessage = ({ data }) => {
        if (memory && data?.type === 'epoch') {
          memory.sample();
          return;
        }
        if (data?.type !== 'result' || !complete(data.result, input, !!base)) return fail();
        memory?.attach(data.result.report);
        resolve(data.result);
      };
      // Preserve ownership of the caller's checkpoint across failure or cancellation.
      worker.postMessage({ request: input, base, ...(memory ? { notifyEpoch: true } : {}) });
    });
  } finally {
    clearTimeout(timer);
    if (cancel) signal.removeEventListener('abort', cancel);
    worker.terminate();
  }
}
