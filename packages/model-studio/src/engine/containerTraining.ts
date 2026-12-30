import { meanOf, percentile, rougeL, round4, type DatasetRow } from '@builderforce/model-artifact';
import { BPETokenizer, EvermindLM, EvermindModelPackage } from '@seanhogg/builderforce-memory-engine';
import { cpu } from '@webdit/torch/autograd';
import { trainingEvidence } from './containerRetrieval';
import {
  containerLimits, containerQuestion, validateContainerRequest,
  type ContainerMeasurements, type ContainerResult, type ContainerTrainingRequest,
} from './containerTypes';
import { assertPairedBase, LORA_TARGET_MODULE } from './loraArtifact';
import { ADAPTER_SEED, BASE_SEED, trainLoRAOnEngine } from './loraEngineTrainer';
import type { TrainingParams, TrainRunMetrics } from './protocol';

// A small causal convolutional MoE. Only the tokenizer sees the training set at initialization.
const modelId = 'local-evermind';
const limits = { vocabSize: 8192, dModel: 96, numLayers: 2, convKernel: 128, hiddenDim: 256, numExperts: 4, topK: 4 };
const now = () => typeof performance === 'undefined' ? Date.now() : performance.now();

/** Bound the raw JSON before the engine creates its Maps. Repeated merges would otherwise
 * collapse to one entry, and a single huge vocabulary entry can expand on every decode step. */
function readTokenizer(pkg: EvermindModelPackage): BPETokenizer {
  const section = pkg.tokenizer;
  if (!section || section.byteLength > 512 * 1024 || pkg.manifest.tokenizerFormat !== 'BPE0') {
    throw Error('Missing or oversized embedded tokenizer');
  }
  const spec = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(section)) as ReturnType<BPETokenizer['toObject']>;
  const token = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= 512;
  if (!spec?.vocab || typeof spec.vocab !== 'object' || Array.isArray(spec.vocab) ||
      !Array.isArray(spec.merges) || spec.merges.length > limits.vocabSize ||
      !spec.merges.every(pair => typeof pair === 'string' && pair.length <= 513 && pair.split(' ').length === 2) ||
      (spec.specials !== undefined && (!spec.specials || typeof spec.specials !== 'object' ||
        Array.isArray(spec.specials) || !Object.values(spec.specials).every(token)))) {
    throw Error('Invalid tokenizer specification');
  }
  const words = Object.keys(spec.vocab);
  if (words.length !== pkg.manifest.config['vocabSize'] || !words.every(token) ||
      !Object.values(spec.vocab).every(id => Number.isInteger(id) && id >= 0 && id < words.length)) {
    throw Error('Invalid tokenizer vocabulary');
  }
  const tokenizer = new BPETokenizer();
  tokenizer.loadFromSpec(spec);
  if (tokenizer.idToToken.size !== words.length) throw Error('Duplicate token index');
  return tokenizer;
}

function openPackage(bytes: ArrayBuffer) {
  if (bytes.byteLength > containerLimits.baseBytes) throw Error('Package too large');
  const pkg = EvermindModelPackage.fromBlob(bytes);
  const { config, modality, modelType } = pkg.manifest;
  if (modelType !== 'evermind-lm' || (modality ?? 'text') !== 'text' || !pkg.validate().ok) throw Error('Invalid text LM');
  // Bound every model dimension before loadLM allocates weights from untrusted manifest values.
  for (const [key, max] of Object.entries(limits)) {
    const size = config[key];
    if (size === undefined || !Number.isInteger(size) || size < 1 || size > max) throw Error('Unsupported local LM dimensions');
  }
  const tokenizer = readTokenizer(pkg);
  const model = pkg.loadLM();
  assertPairedBase(tokenizer, model);
  if (!model.parameters().every(p => p.data.every(Number.isFinite))) throw Error('Invalid model weights');
  return { tokenizer, model };
}

function basePackage(examples: string[], imported?: ArrayBuffer): ArrayBuffer {
  let tokenizer: BPETokenizer;
  let model: EvermindLM;
  if (imported) {
    ({ tokenizer, model } = openPackage(imported));
  } else {
    tokenizer = new BPETokenizer();
    tokenizer.train(examples, { numMerges: 128 });
    model = new EvermindLM({
      vocabSize: tokenizer.vocabSize, dModel: 16, numLayers: 1, convKernel: 64,
      hiddenDim: 32, numExperts: 2, topK: 1, seed: BASE_SEED,
    });
  }
  // Both controls and the trainer start from the same precision as the frozen LoRA base.
  return EvermindModelPackage.fromLM(model, {
    name: modelId, version: '1.0.0', tokenizer, fp16: true,
    card: { description: imported ? 'Local FP16 copy of imported BuilderForce model' : 'Untrained seeded BuilderForce model' },
  }).toBlob();
}

/** Batch sub-clock-resolution operations until the clock advances. Do not invent a time. */
function measure<T>(operation: () => T) {
  const start = now();
  for (let n = 1; n <= 100; n++) {
    const result = operation();
    const elapsed = now() - start;
    if (elapsed > 0) return { result, ms: elapsed / n };
  }
  throw Error('No usable process clock');
}

function example(row: DatasetRow) {
  return containerQuestion(row) + '\n' + row.output.trim();
}

function prompt(row: DatasetRow, lookup?: ReturnType<typeof trainingEvidence>) {
  const question = containerQuestion(row);
  const match = lookup?.(question);
  const prefix = match ? 'Example:\n' + example(match) + '\n\nQuestion:\n' : '';
  return prefix + question + '\n';
}

/** Byte BPE can silently omit unknown bytes. Check the exact sequences before training,
 * including the retrieved prompt format. Holdout answers are only used for scoring. */
function verifyEncoding(tokenizer: BPETokenizer, request: ContainerTrainingRequest) {
  function check(text: string) {
    const ids = tokenizer.encode(text);
    if (!ids.length || tokenizer.decode(ids) !== text) throw Error('Tokenizer cannot represent the supplied text');
  }
  for (const row of request.train) {
    check(prompt(row));
    check(row.output.trim());
    check(example(row));
  }
  const lookup = trainingEvidence(request.train);
  for (const row of request.eval) {
    check(prompt(row));
    check(prompt(row, lookup));
  }
}

function evaluate(bytes: ArrayBuffer, rows: DatasetRow[], knowledge?: DatasetRow[]): ContainerMeasurements {
  const load = measure(() => ({
    ...openPackage(bytes), lookup: knowledge ? trainingEvidence(knowledge) : undefined,
  }));
  const { model, tokenizer, lookup } = load.result;
  const times: number[] = [];
  const scores: number[] = [];
  let tokens = 0;
  for (const row of rows) {
    const { result, ms } = measure(() => {
      const ids = tokenizer.encode(prompt(row, lookup), { addBos: true });
      return model.generate(ids, {
        maxNewTokens: 128, temperature: 0, ...(tokenizer.eosId !== null ? { stopToken: tokenizer.eosId } : {}),
      });
    });
    times.push(ms);
    tokens += result.length;
    const output = tokenizer.decode(result.filter(id => id !== tokenizer.eosId && id !== tokenizer.bosId && id !== tokenizer.padId));
    scores.push(round4(rougeL(output, row.output)));
  }
  return {
    loadMs: load.ms, latencyMs: percentile(times, 50), rougeL: round4(meanOf(scores)),
    tokensPerSec: tokens * 1000 / times.reduce((total, ms) => total + ms, 0),
  };
}

/** No network, persistence or publication. All inputs and outputs remain in the calling process. */
export async function runContainerTraining(
  request: ContainerTrainingRequest, imported?: ArrayBuffer, onEpoch?: () => void,
): Promise<ContainerResult> {
  validateContainerRequest(request, imported);
  const examples = request.train.map(example);
  const base = basePackage(examples, imported);
  const paired = openPackage(base);
  verifyEncoding(paired.tokenizer, request);
  const params: TrainingParams = {
    method: 'lora', precision: 'float16', epochs: request.epochs ?? 2,
    batchSize: 1, gradientAccumulationSteps: 1, learningRate: 0.005,
    loraConfig: { rank: 4, alpha: 8, targetModules: [LORA_TARGET_MODULE] },
  };
  let training: TrainRunMetrics | undefined;
  const artifact = await trainLoRAOnEngine(cpu, { modelId, examples, params }, {
    log() {}, epoch() { onEpoch?.(); }, progress() {}, isCancelled: () => false,
    metrics({ peakMemoryBytes: _estimate, ...measured }) { training = measured; },
  }, paired);
  if (artifact?.rung !== 'lora' || !training || !Number.isFinite(training.finalLoss) || !training.steps) {
    throw Error('Training did not produce a finite adapter');
  }
  const model = artifact.evermindPackage;
  return {
    base, model, adapter: artifact.bytes,
    report: {
      version: 1, device: 'cpu', baseKind: imported ? 'imported' : 'seeded', seed: imported ? null : BASE_SEED,
      adapterSeed: ADAPTER_SEED, rank: params.loraConfig.rank, alpha: params.loraConfig.alpha, learningRate: params.learningRate,
      trainRows: request.train.length, evalRows: request.eval.length,
      trainableParams: artifact.trainableParams, training,
      baseParams: paired.model.parameters().reduce((sum, param) => sum + param.data.length, 0),
      baseline: evaluate(base, request.eval),
      retrieval: evaluate(base, request.eval, request.train),
      candidate: evaluate(model, request.eval, request.train),
    },
  };
}
