import { describe, expect, it } from 'vitest';
import { BPETokenizer, EvermindLM, EvermindModelPackage } from '@seanhogg/builderforce-memory-engine';
import { runContainerTraining } from './containerTraining';
import { trainingEvidence } from './containerRetrieval';
import { containerLimits, trainingFileBuffer, validateContainerRequest } from './containerTypes';

const train = [
  { instruction: 'Deploy alpha', output: 'use blue' },
  { instruction: 'Deploy beta', output: 'use green' },
  { instruction: 'Deploy gamma', output: 'use yellow' },
];
const request = { train, eval: [{ instruction: 'Deploy', input: 'alpha again', output: 'blue' }], epochs: 1 };

describe('local WebContainer training', () => {
  it('regression: reuse a full worker file but isolate partial buffers', () => {
    const file = new Uint8Array(containerLimits.baseBytes);
    expect(trainingFileBuffer(file)).toBe(file.buffer);
    const adjacent = Uint8Array.of(77, 4, 9, 88);
    const isolated = trainingFileBuffer(adjacent.subarray(1, 3));
    adjacent.fill(0);
    expect([...new Uint8Array(isolated)]).toEqual([4, 9]);
    for (const input of [undefined, 'text', new Uint8Array(0)]) expect(() => trainingFileBuffer(input)).toThrow();
  });

  it('rejects empty, overlapping, duplicate and excessive inputs before training', () => {
    for (const invalid of [
      { train: [] }, { eval: [] }, { train: [...train, train[0]!] },
      { eval: [{ instruction: '  DEPLOY   ALPHA', output: 'changed' }] },
      { eval: [{ instruction: 'new', output: '  ' }] },
      { train: [{ ...train[0]!, group: 'x' }], eval: [{ ...request.eval[0]!, group: 'x' }] },
      { epochs: 1.5 }, { epochs: containerLimits.epochs + 1 },
      { eval: [{ instruction: 'x'.repeat(containerLimits.rowChars), output: 'y' }] },
    ]) expect(() => validateContainerRequest({ ...request, ...invalid })).toThrow();
    expect(() => validateContainerRequest(request, new ArrayBuffer(0))).toThrow();
  });

  it('uses only prompt terms, rarity and length normalization, resolving ties by train order', () => {
    const evidence = trainingEvidence(train);
    expect(evidence('green')).toBeUndefined();
    expect(evidence('Deploy deploy')).toBe(train[0]);
    expect(evidence('beta')).toBe(train[1]);
    const rows = [
      { instruction: 'common frequent', output: 'one' },
      { instruction: 'common frequent extra', output: 'two' },
      { instruction: 'rare', output: 'three' },
    ];
    expect(trainingEvidence(rows)('common frequent rare')).toBe(rows[2]);
    expect(trainingEvidence(rows)('common')).toBe(rows[0]);
  });

  it('refuses corrupt or unpaired local packages', async () => {
    await expect(runContainerTraining(request, new ArrayBuffer(16))).rejects.toThrow();
    const lm = new EvermindLM({ vocabSize: 8, dModel: 8, numLayers: 1, hiddenDim: 8 });
    const unpaired = EvermindModelPackage.fromLM(lm, {
      name: 'unpaired', version: '1', card: { description: 'test' },
    });
    await expect(runContainerTraining(request, unpaired.toBlob())).rejects.toThrow(/tokenizer/);
  });

  function imported(change: (spec: ReturnType<BPETokenizer['toObject']>) => void) {
    const tokenizer = new BPETokenizer();
    tokenizer.train(['base'], { numMerges: 0 });
    const spec = tokenizer.toObject();
    change(spec);
    tokenizer.loadFromSpec(spec);
    const lm = new EvermindLM({ vocabSize: tokenizer.vocabSize, dModel: 8, numLayers: 1, hiddenDim: 8 });
    return EvermindModelPackage.fromLM(lm, {
      name: 'import', version: '1', card: { description: 'test' }, tokenizer,
    }).toBlob();
  }

  it('bounds the raw tokenizer, vocabulary tokens and merge table of a valid package', async () => {
    for (const length of [513, 600_000]) {
      const base = imported(spec => { spec.vocab['z'.repeat(length)] = Object.keys(spec.vocab).length; });
      await expect(runContainerTraining(request, base)).rejects.toThrow(/tokenizer/);
    }
    for (const merges of [['a ' + 'b'.repeat(512)], Array.from({ length: 8193 }, (_, i) => 'a ' + i)]) {
      const base = imported(spec => { spec.merges = merges; });
      await expect(runContainerTraining(request, base)).rejects.toThrow(/tokenizer/);
    }
  });

  it.each(['D', 'u', 'i', 'x'])('rejects a missing byte in a training prompt, answer, holdout or retrieval prefix (%s)', async byte => {
    const base = imported(({ vocab }) => {
      vocab['unused'] = vocab[byte]!;
      delete vocab[byte];
    });
    await expect(runContainerTraining(request, base)).rejects.toThrow(/cannot represent/);
  });

  it('trains and reloads a real adapter, with no held-out targets entering training or retrieval', async () => {
    let completedEpochs = 0;
    const { report, model, base, adapter } = await runContainerTraining(request, undefined, () => { completedEpochs++; });
    expect(completedEpochs).toBe(report.training.epochs);
    expect(report).toMatchObject({
      version: 1, device: 'cpu', baseKind: 'seeded', trainRows: 3, evalRows: 1,
      training: { epochs: 1, steps: 3, cancelled: false },
    });
    expect(report.training.peakMemoryBytes).toBeUndefined();
    expect(Number.isFinite(report.training.finalLoss)).toBe(true);
    for (const arm of [report.baseline, report.retrieval, report.candidate]) {
      expect(arm.loadMs).toBeGreaterThan(0);
      expect(arm.latencyMs).toBeGreaterThan(0);
      expect(arm.tokensPerSec).toBeGreaterThan(0);
      expect(arm.rougeL).toBeGreaterThanOrEqual(0);
      expect(arm.rougeL).toBeLessThanOrEqual(1);
      expect(arm.peakBytes).toBeUndefined();
    }
    const before = EvermindModelPackage.fromBlob(base);
    const after = EvermindModelPackage.fromBlob(model);
    expect(after.validate().ok).toBe(true);
    expect(after.loadTokenizer()).toBeInstanceOf(BPETokenizer);
    expect(after.loadTokenizer()!.toObject()).toEqual(before.loadTokenizer()!.toObject());
    const original = before.loadLM().parameters();
    const trained = after.loadLM().parameters();
    expect(trained[0]!.data).not.toEqual(original[0]!.data);
    expect(trained.slice(1)).toEqual(original.slice(1));
    expect(adapter.byteLength).toBeGreaterThan(8);
    const changed = { ...request, eval: [{ ...request.eval[0]!, output: 'holdout only' }] };
    const rerun = await runContainerTraining(changed, base);
    expect(rerun.report.baseKind).toBe('imported');
    expect(rerun.report.seed).toBeNull();
    expect(rerun.report.training.finalLoss).toBe(report.training.finalLoss);
    expect(new Uint8Array(rerun.adapter)).toEqual(new Uint8Array(adapter));
    expect(JSON.stringify(rerun.report)).not.toContain('holdout only');
  });
});
