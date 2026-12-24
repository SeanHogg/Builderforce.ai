import { describe, expect, it } from 'vitest';
import { BPETokenizer, EvermindLM, EvermindModelPackage } from '@seanhogg/builderforce-memory-engine';
import { cpu } from '@webdit/torch/autograd';
import { EvermindEngineGraph } from './evermindEngineGraph';
import { trainLoRAOnEngine, type EngineTrainingHooks } from './loraEngineTrainer';
import type { TrainingParams, TrainRunMetrics } from './protocol';

/**
 * The browser trainer's rungs on the engine's CPU reference backend (no GPU): the SAME loop
 * trains an adapter (lora) or every weight (cpt, full), and every run reports what it measured.
 */

const CONFIG = { vocabSize: 23, dModel: 8, numLayers: 2, convKernel: 3, hiddenDim: 16, numExperts: 4, topK: 2, seed: 7 };
const MODEL_CONFIG = { dModel: 8, numLayers: 1, hiddenDim: 16, numExperts: 2, topK: 1 };
const DEFAULT_BASE_SEED = 0x42f0ce; // the trainer's default base seed
const EXAMPLES = ['the quick brown fox jumps', 'over the lazy dog again', 'the dog sleeps by the fox'];

function params(method: TrainingParams['method'], epochs = 2): TrainingParams {
  // int8 ⇒ the package is written fp32, so packaged weights compare exactly.
  return { epochs, batchSize: 1, learningRate: 5e-3, gradientAccumulationSteps: 1, precision: 'int8', loraConfig: { rank: 2, alpha: 4, targetModules: ['embed_tokens'] }, method };
}

function hooks(overrides: Partial<EngineTrainingHooks> = {}): EngineTrainingHooks & { measured: TrainRunMetrics[] } {
  const measured: TrainRunMetrics[] = [];
  return { log: () => undefined, progress: () => undefined, epoch: () => undefined, isCancelled: () => false, metrics: (m) => measured.push(m), measured, ...overrides };
}

/** The untrained base the trainer builds for EXAMPLES (same tokenizer, same seed). */
function untrainedBase(): EvermindLM {
  const tokenizer = new BPETokenizer();
  tokenizer.train(EXAMPLES, { numMerges: Math.min(512, Math.max(64, EXAMPLES.length * 8)) });
  return new EvermindLM({ vocabSize: tokenizer.vocabSize, seed: DEFAULT_BASE_SEED, ...MODEL_CONFIG });
}

function maxAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let max = 0;
  for (let i = 0; i < a.length; i += 1) max = Math.max(max, Math.abs(a[i]! - b[i]!));
  return max;
}

describe('EvermindEngineGraph trainable option', () => {
  it('frozen by default: no trainable leaves', () => {
    const graph = new EvermindEngineGraph(new EvermindLM(CONFIG), cpu);
    try {
      expect(graph.parameters()).toEqual([]);
    } finally {
      graph.dispose();
    }
  });

  it('trainable: every layer weight is a requiresGrad leaf, covering every parameter but the embedding', () => {
    const model = new EvermindLM(CONFIG);
    const graph = new EvermindEngineGraph(model, cpu, { trainable: true });
    try {
      const leaves = graph.parameters();
      expect(leaves.length).toBeGreaterThan(0);
      expect(leaves.every((t) => t.requiresGrad)).toBe(true);
      const layerElements = model.parameters().slice(1).reduce((n, p) => n + p.data.length, 0);
      expect(leaves.reduce((n, t) => n + t.size, 0)).toBe(layerElements);
      expect(graph.uploadedElements).toBe(layerElements);
    } finally {
      graph.dispose();
    }
  });

  it('writeBack copies the graph weights into a model exactly (the conv taps reassemble the kernel)', async () => {
    const source = new EvermindLM(CONFIG);
    const target = new EvermindLM({ ...CONFIG, seed: 99 });
    const graph = new EvermindEngineGraph(source, cpu, { trainable: true });
    try {
      await graph.writeBack(target);
    } finally {
      graph.dispose();
    }
    source.parameters().slice(1).forEach((p, i) => expect(Array.from(target.parameters()[i + 1]!.data)).toEqual(Array.from(p.data)));
  });

  it('writeBack refuses a frozen graph', async () => {
    const model = new EvermindLM(CONFIG);
    const graph = new EvermindEngineGraph(model, cpu);
    try {
      await expect(graph.writeBack(model)).rejects.toThrow(/frozen/);
    } finally {
      graph.dispose();
    }
  });
});

describe('trainLoRAOnEngine rungs', () => {
  it('lora keeps adapter-only training: a safetensors adapter, layer weights unchanged', async () => {
    const artifact = await trainLoRAOnEngine(cpu, { modelId: 'rung-lora', params: params('lora'), examples: EXAMPLES, modelConfig: MODEL_CONFIG }, hooks());
    expect(artifact?.rung).toBe('lora');
    if (artifact?.rung !== 'lora') return;
    expect(artifact.format).toBe('safetensors');
    expect(artifact.bytes.byteLength).toBeGreaterThan(0);
    const trained = EvermindModelPackage.fromBlob(artifact.evermindPackage).loadLM();
    const base = untrainedBase();
    expect(maxAbsDiff(trained.parameters()[1]!.data, base.parameters()[1]!.data)).toBe(0);
  });

  it('full makes every parameter trainable: the merged .evermind carries changed layer weights and no adapter', async () => {
    const artifact = await trainLoRAOnEngine(cpu, { modelId: 'rung-full', params: params('full'), examples: EXAMPLES, modelConfig: MODEL_CONFIG }, hooks());
    expect(artifact?.rung).toBe('full');
    expect(artifact?.format).toBe('evermind');
    expect(artifact && 'bytes' in artifact).toBe(false);
    const trained = EvermindModelPackage.fromBlob(artifact!.evermindPackage).loadLM();
    const base = untrainedBase();
    expect(artifact!.trainableParams).toBe(base.parameters().reduce((n, p) => n + p.data.length, 0));
    expect(maxAbsDiff(trained.parameters()[1]!.data, base.parameters()[1]!.data)).toBeGreaterThan(0); // a layer weight moved
    expect(maxAbsDiff(trained.emb, base.emb)).toBeGreaterThan(0);
  });

  it('cpt trains every weight over corpus text through the same loop', async () => {
    const artifact = await trainLoRAOnEngine(cpu, { modelId: 'rung-cpt', params: params('cpt'), examples: EXAMPLES, modelConfig: MODEL_CONFIG }, hooks());
    expect(artifact?.rung).toBe('cpt');
    expect(artifact?.filename).toMatch(/-cpt\.evermind$/);
  });
});

describe('trainLoRAOnEngine metrics', () => {
  it('reports what it measured on success', async () => {
    const h = hooks();
    await trainLoRAOnEngine(cpu, { modelId: 'metrics', params: params('lora', 2), examples: EXAMPLES, modelConfig: MODEL_CONFIG }, h);
    expect(h.measured).toHaveLength(1);
    const m = h.measured[0]!;
    expect(m.steps).toBe(EXAMPLES.length * 2);
    expect(m.epochs).toBe(2);
    expect(m.tokens).toBeGreaterThan(0);
    expect(m.wallMs).toBeGreaterThanOrEqual(0);
    expect(m.tokensPerSec).toBeGreaterThan(0);
    expect(Number.isFinite(m.finalLoss)).toBe(true);
    expect(m.peakMemoryBytes).toBeGreaterThan(0); // the engine-tensor accounting where no heap sample exists
    expect(m.cancelled).toBe(false);
  });

  it('reports on cancel, with cancelled set', async () => {
    let epochs = 0;
    const h = hooks({ epoch: () => { epochs += 1; }, isCancelled: () => epochs >= 1 });
    const artifact = await trainLoRAOnEngine(cpu, { modelId: 'metrics-cancel', params: params('full', 50), examples: EXAMPLES, modelConfig: MODEL_CONFIG }, h);
    expect(artifact).toBeNull();
    expect(h.measured).toHaveLength(1);
    expect(h.measured[0]!.cancelled).toBe(true);
    expect(h.measured[0]!.epochs).toBe(1);
  });

  it('reports on failure too', async () => {
    const h = hooks();
    await expect(trainLoRAOnEngine(cpu, { modelId: 'metrics-fail', params: params('lora'), examples: ['   '], modelConfig: MODEL_CONFIG }, h)).rejects.toMatchObject({ name: 'StudioError', code: 'noTrainingText' });
    expect(h.measured).toHaveLength(1);
    expect(h.measured[0]!.steps).toBe(0);
    expect(h.measured[0]!.cancelled).toBe(false);
  });
});
