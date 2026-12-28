/**
 * The browser fine-tune on the `@webdit/torch` engine — what the training worker runs,
 * for every rung in {@link BROWSER_RUNGS}. Forward, backward and AdamW all go through the
 * engine's autograd: the adapter rung's merged weight is the engine's `loraMerge` op (the
 * moved `LORA_FORWARD_WGSL` / `LORA_BACKWARD_WGSL` kernels on WebGPU) and the update is
 * `optim.AdamW` (`ADAMW_WGSL`). The same code runs on the CPU reference backend when the
 * worker has no GPU, so there is one algorithm, not two.
 *
 * The rung decides only WHICH tensors are trainable:
 *   - `adapter` (lora): the adapter A/B; the Evermind base is uploaded as frozen constants
 *     and checked unchanged before the artifact is packaged.
 *   - `all` (cpt, full): the embedding and every layer weight; the trained values are
 *     written back into the EvermindLM and packaged as the merged `.evermind`.
 *
 * Every run reports what it MEASURED ({@link TrainRunMetrics}) through `hooks.metrics`, on
 * success, cancel and failure alike.
 */

import {
  BPETokenizer,
  EvermindLM,
  EvermindLMLoRA,
  importEvermind,
  type BaseQuant,
} from '@seanhogg/builderforce-memory-engine';
import { F, keep, optim, tensor, type Backend, type DeviceTensor } from '@webdit/torch/autograd';
import { StudioError } from '../studioError';
import { browserRung } from './browserRungs';
import { EvermindEngineGraph } from './evermindEngineGraph';
import { assertPairedBase, packageBrowserLoRAArtifact, packageBrowserMergedArtifact } from './loraArtifact';
import type { BrowserTrainedArtifact, EngineTrainingRequest, TrainingProgress, TrainingStep, TrainRunMetrics } from './protocol';

export interface EngineTrainingHooks {
  log(message: string): void;
  progress(progress: TrainingProgress): void;
  epoch(step: TrainingStep): void;
  /** Polled between sequences; true stops the run without an artifact. */
  isCancelled(): boolean;
  /** What the run measured — called once as it ends, whichever way it ends. */
  metrics?(metrics: TrainRunMetrics): void;
}

/** Minimum gap between progress events, and between yields to the worker's message loop. */
const PROGRESS_INTERVAL_MS = 250;
const YIELD_INTERVAL_MS = 30;
/**
 * Most predictions scored in one forward/backward window: bounds activation
 * memory and the T × vocab head for long sequences. Exact — see
 * `EvermindEngineGraph.backwardSequence`.
 */
export const MAX_SCORED_PER_WINDOW = 512;
export const BASE_SEED = 0x42f0ce;
const DEFAULT_BASE = { dModel: 96, numLayers: 2, hiddenDim: 192, seed: BASE_SEED } as const;
export const ADAPTER_SEED = 0x10a0;
const FLOAT32_BYTES = 4;
/** AdamW keeps two moments per trainable element. */
const ADAMW_STATE_PER_ELEMENT = 2;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** A macrotask, so a `cancel` message queued behind a CPU-bound loop is delivered. */
const yieldToEvents = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The JS heap in use, where the context exposes it (Chromium's `performance.memory`); else undefined. */
function sampleHeapBytes(): number | undefined {
  const memory = (globalThis as { performance?: { memory?: { usedJSHeapSize?: unknown } } }).performance?.memory;
  return typeof memory?.usedJSHeapSize === 'number' ? memory.usedJSHeapSize : undefined;
}

function buildBase(request: EngineTrainingRequest, examples: string[]): { tokenizer: BPETokenizer; model: EvermindLM } {
  const tokenizer = new BPETokenizer();
  if (request.tokenizerSpec) tokenizer.loadHuggingFace(request.tokenizerSpec);
  else tokenizer.train(examples, { numMerges: Math.min(512, Math.max(64, examples.length * 8)) });
  const model = request.baseCheckpoint
    ? importEvermind(new Uint8Array(request.baseCheckpoint))
    : new EvermindLM({ vocabSize: tokenizer.vocabSize, ...DEFAULT_BASE, ...request.modelConfig });
  assertPairedBase(tokenizer, model);
  return { tokenizer, model };
}

function sameValues(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (!Object.is(a[i], b[i])) return false;
  return true;
}

/** The trainable tensors of one rung, how the embedding is formed, and how the result is packaged. */
interface RungSetup {
  graph: EvermindEngineGraph;
  trainables: DeviceTensor[];
  embed: () => DeviceTensor;
  description: string;
  /** Float32 elements uploaded outside the graph (base, adapter or embedding). */
  ownedElements: number;
  finish(): Promise<BrowserTrainedArtifact>;
}

/**
 * Train one rung and package it. Resolves `null` when cancelled. Every engine tensor it
 * creates is released before it returns, on every path.
 */
export async function trainLoRAOnEngine(
  backend: Backend,
  request: EngineTrainingRequest,
  hooks: EngineTrainingHooks,
  /** Already decoded local package. Preserve its embedded BPE special tokens and exact weights. */
  pairedBase?: { model: EvermindLM; tokenizer: BPETokenizer },
): Promise<BrowserTrainedArtifact | null> {
  const started = now();
  const { params } = request;
  const method = params.method ?? 'lora';
  const rung = browserRung(method);
  let optimizerSteps = 0;
  let tokens = 0;
  let epochsDone = 0;
  let finalLoss: number | undefined;
  let cancelled = false;
  let heapPeak: number | undefined;
  let accountedBytes: number | undefined;
  const sampleHeap = () => {
    const heap = sampleHeapBytes();
    if (heap !== undefined) heapPeak = Math.max(heapPeak ?? 0, heap);
  };
  const owned: DeviceTensor[] = [];
  const own = (t: DeviceTensor) => { owned.push(keep(t)); return t; };
  const graphs: EvermindEngineGraph[] = [];
  const ownGraph = (g: EvermindEngineGraph) => { graphs.push(g); return g; };
  let optimizer: optim.AdamW | null = null;
  try {
    const examples = request.examples.map((item) => item.trim()).filter(Boolean);
    if (examples.length === 0) throw new StudioError('noTrainingText');
    const { tokenizer, model } = pairedBase ?? buildBase(request, examples);
    if (pairedBase) assertPairedBase(tokenizer, model);
    const sequences = examples.map((text) => tokenizer.encode(text, { addBos: true, addEos: true })).filter((s) => s.length > 1);
    if (sequences.length === 0) throw new StudioError('noTrainableSequences');
    sampleHeap();

    const o = { backend };
    const setupAdapter = (): RungSetup => {
      const quant: BaseQuant = params.precision === 'int8' ? 'int8' : 'fp16';
      const lora = new EvermindLMLoRA(model, { rank: params.loraConfig.rank, alpha: params.loraConfig.alpha, baseQuant: quant, seed: ADAPTER_SEED });
      const { adapter } = lora;
      const frozenBase = lora.mergedEmb(); // B starts at zero, so this is the (quantized) frozen base
      const graph = ownGraph(new EvermindEngineGraph(model, backend));
      const base = own(tensor(frozenBase, [adapter.rows, adapter.cols], o));
      const a = own(tensor(adapter.A, [adapter.rank, adapter.cols], { ...o, requiresGrad: true }));
      const b = own(tensor(adapter.B, [adapter.rows, adapter.rank], { ...o, requiresGrad: true }));
      return {
        graph,
        trainables: [a, b],
        embed: () => F.loraMerge(base, a, b, adapter.scale),
        description: `Training ${adapter.numParams().toLocaleString()} adapter parameters; base weights are frozen.`,
        ownedElements: frozenBase.length + adapter.A.length + adapter.B.length,
        async finish() {
          if (!sameValues(await base.data(), frozenBase)) {
            throw new Error('Frozen-base invariant failed: base weights changed during LoRA training.');
          }
          adapter.A.set(await a.data());
          adapter.B.set(await b.data());
          return packageBrowserLoRAArtifact({ lora, model, tokenizer, modelId: request.modelId, params, sequenceCount: sequences.length });
        },
      };
    };
    const setupAllWeights = (merged: 'cpt' | 'full'): RungSetup => {
      const graph = ownGraph(new EvermindEngineGraph(model, backend, { trainable: true }));
      const emb = own(tensor(model.emb, [model.config.vocabSize, model.config.dModel], { ...o, requiresGrad: true }));
      const total = model.parameters().reduce((sum, p) => sum + p.data.length, 0);
      return {
        graph,
        trainables: [emb, ...graph.parameters()],
        embed: () => emb,
        description: `Training all ${total.toLocaleString()} parameters (${merged}).`,
        ownedElements: model.emb.length,
        async finish() {
          model.emb.set(await emb.data());
          await graph.writeBack(model);
          return packageBrowserMergedArtifact({ model, tokenizer, modelId: request.modelId, params, sequenceCount: sequences.length, rung: merged });
        },
      };
    };
    const setup = rung.trainable === 'adapter' || method === 'lora' ? setupAdapter() : setupAllWeights(method);
    const { graph } = setup;
    const opt = new optim.AdamW(setup.trainables, { lr: params.learningRate, betas: [0.9, 0.999], eps: 1e-8, weightDecay: 0.01 });
    optimizer = opt;
    const trainableElements = setup.trainables.reduce((sum, t) => sum + t.size, 0);
    const graphElements = graph.uploadedElements;
    // The engine tensors this run allocated: base/adapter/embedding, the graph's weights, AdamW's moments.
    accountedBytes = FLOAT32_BYTES * (setup.ownedElements + graphElements + ADAMW_STATE_PER_ELEMENT * trainableElements);
    const accumulate = Math.max(1, params.gradientAccumulationSteps);
    hooks.log(setup.description);

    let lastProgress = -Infinity;
    let lastYield = now();
    for (let epoch = 1; epoch <= params.epochs; epoch += 1) {
      let count = 0, pending = 0, loss = 0;
      // The epoch's loss stays on the device; it is read back only when reported.
      let lossSum: DeviceTensor | null = null;
      const meanLoss = async () => (lossSum && count ? (await lossSum.item()) / count : 0);
      const report = async (force: boolean) => {
        const at = now();
        if (!force && at - lastProgress < PROGRESS_INTERVAL_MS) return;
        lastProgress = at;
        sampleHeap();
        const seconds = Math.max((at - started) / 1000, 1e-3);
        hooks.progress({ epoch, step: optimizerSteps, loss: await meanLoss(), tokensPerSecond: tokens / seconds });
      };
      const flush = async () => {
        if (!pending) return;
        opt.step(1 / pending);
        opt.zeroGrad();
        pending = 0;
        optimizerSteps += 1;
        await report(false);
      };
      try {
        for (const sequence of sequences) {
          if (hooks.isCancelled()) { cancelled = true; return null; }
          const sequenceLoss = await graph.backwardSequence(sequence, setup.embed, MAX_SCORED_PER_WINDOW);
          if (lossSum) {
            const next: DeviceTensor = keep(F.add(lossSum, sequenceLoss));
            lossSum.dispose();
            sequenceLoss.dispose();
            lossSum = next;
          } else lossSum = sequenceLoss;
          count += 1; pending += 1; tokens += sequence.length;
          if (pending >= accumulate) await flush();
          if (now() - lastYield > YIELD_INTERVAL_MS) { await yieldToEvents(); lastYield = now(); }
        }
        await flush();
        await report(true);
        loss = await meanLoss();
      } finally {
        (lossSum as DeviceTensor | null)?.dispose();
      }
      epochsDone = epoch;
      finalLoss = loss;
      hooks.epoch({ epoch, step: epoch, loss, learningRate: params.learningRate });
      hooks.log(`Epoch ${epoch}/${params.epochs} — loss ${loss.toFixed(4)}`);
      await yieldToEvents();
      lastYield = now();
    }
    if (hooks.isCancelled()) { cancelled = true; return null; }
    const artifact = await setup.finish();
    sampleHeap();
    return artifact;
  } finally {
    optimizer?.dispose();
    for (const t of owned) t.dispose();
    for (const g of graphs) g.dispose();
    const wallMs = now() - started;
    const peakMemoryBytes = heapPeak ?? accountedBytes;
    hooks.metrics?.({
      steps: optimizerSteps,
      epochs: epochsDone,
      tokens,
      tokensPerSec: tokens / Math.max(wallMs / 1000, 1e-3),
      wallMs,
      ...(peakMemoryBytes !== undefined ? { peakMemoryBytes } : {}),
      ...(finalLoss !== undefined ? { finalLoss } : {}),
      cancelled,
    });
  }
}
