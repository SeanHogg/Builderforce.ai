import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { artifactDigest, optimizationVerdict } from '@builderforce/model-artifact';
import { expect, it } from 'vitest';
import { optimizationRowsDigest } from './application/modelArtifacts/optimizationEval';
import { buildTrainingNotebook } from './application/training/notebook/buildTrainingNotebook';
import { FakeTrainingJobs } from './application/training/trainingFakes.testUtil';
import { sha256Bytes } from './domain/shared/hash';

// This multi-minute CPU exercise is opt-in. Normal API tests never start Python.
it.runIf(process.env.BF_QWEN_PILOT === '1')('trains and compares three Qwen3 arms on a pinned CPU snapshot', async () => {
  const revision = process.env.QWEN_REVISION;
  expect(revision).toBe('c1899de289a04d12100db370d81485cdf75e47ca');
  const job = new FakeTrainingJobs().seed({
    id: 'qwen3-cpu-pilot',
    datasetId: process.env.BF_CODING_PILOT === 'true' ? 'coding-repair-v1' : 'public-optimization-60-30',
    executor: 'notebook', method: 'lora', baseModel: 'Qwen/Qwen3-0.6B@' + revision,
    epochs: 1, batchSize: 1, learningRate: 0.0002, loraRank: 8,
  });
  const generated = buildTrainingNotebook({
    job, apiBase: 'https://offline.invalid', jobToken: 'synthetic-job-token', outputs: [], optimization: true,
  });
  if (!generated.ok) throw new Error(generated.code);
  const run = spawnSync('python', ['-I', fileURLToPath(new URL('../qwen-pilot/run.py', import.meta.url))], {
    input: JSON.stringify(generated.notebook), encoding: 'utf8', timeout: 75 * 60_000, maxBuffer: 8 * 1024 * 1024,
  });
  if (run.status) console.log(run.stdout?.split('\n').filter(line => /^frame=/.test(line)));
  const diagnostic = run.stdout?.match(/^BF_FAILED=[A-Za-z]+:[0-9]+$/m)?.[0] ?? 'CPU notebook failed';
  expect(run.error).toBeUndefined();
  expect(run.status, diagnostic).toBe(0);
  const tmp = process.env.RUNNER_TEMP!;
  const work = join(tmp, 'qwen-run');
  const report = JSON.parse(readFileSync(join(work, 'optimization.json'), 'utf8'));
  for (const [file, key] of [['train', 'knowledgeDigest'], ['holdout', 'evalDigest']] as const) {
    const rows = readFileSync(join(tmp, 'splits', file + '.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
    expect(report[key]).toBe(await optimizationRowsDigest(rows));
  }
  const files = ['adapter_config.json', 'adapter_model.safetensors'].map(path => {
    const data = readFileSync(join(work, 'bf-adapter', path));
    return { path, bytes: data.length, data };
  });
  const manifest = await Promise.all(files.map(async ({ path, bytes, data }) =>
    ({ path, bytes, sha256: Buffer.from(await sha256Bytes(data)).toString('hex') })));
  expect(report.artifactDigest).toBe(await artifactDigest({ files: manifest }, sha256Bytes));
  const decision = optimizationVerdict(report);
  writeFileSync(join(work, 'decision.json'), JSON.stringify({ decision, published: false }));
  const lines = ['## Qwen3 0.6B CPU comparison', '', '60 training cases, 30 held-out cases. Lexical and resource decision **' + decision + '**. No model was published.', '',
    '| Arm | ROUGE-L | Load ms | Peak RSS bytes | Median latency ms | Tokens/s |', '|---|---:|---:|---:|---:|---:|'];
  for (const arm of ['baseline', 'retrieval', 'candidate']) {
    const m = report[arm];
    lines.push('| ' + [arm, m.rougeL, m.loadMs, m.peakBytes, m.latencyMs, m.tokensPerSec].join(' | ') + ' |');
  }
  writeFileSync(join(work, 'summary.md'), lines.join('\n') + '\n');
}, 80 * 60_000);
