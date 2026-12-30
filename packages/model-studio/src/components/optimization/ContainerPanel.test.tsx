import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it, vi } from 'vitest';
import { ModelStudio } from '../../ModelStudio';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { webcrypto } from 'node:crypto';
import { comparisonFile, localVerdict, prepareExperiment } from '../../engine/containerExperiment';
import type { ContainerReport } from '../../engine/containerTypes';

const key = (id: string) => 'modelStudio.container.' + id;
const next = () => screen.getByRole('button', { name: 'modelStudio.optimize.next' }) as HTMLButtonElement;
const file = (rows: unknown[]) => {
  const text = rows.map(r => JSON.stringify(r)).join('\n');
  return { size: text.length, text: async () => text } as File;
};
const rows = ['one', 'two', 'three'].map(instruction => ({ instruction, output: 'answer' }));
const metrics = { loadMs: 8, latencyMs: 10, tokensPerSec: 8, rougeL: 0.1 };
const report: ContainerReport = {
  version: 1, baseKind: 'seeded', device: 'cpu', seed: 1, adapterSeed: 2, learningRate: 0.005,
  rank: 4, alpha: 8, trainRows: 2, evalRows: 1, trainableParams: 32, baseParams: 100,
  training: { epochs: 2, steps: 4, tokens: 100, tokensPerSec: 100, wallMs: 1000, finalLoss: 1, cancelled: false },
  baseline: metrics, retrieval: metrics, candidate: { ...metrics, rougeL: 0.5 },
};

function open(run = vi.fn()) {
  const buildDataset = vi.fn();
  const host = makeTestHost({
    engines: { ...makeTestHost().engines, runContainerTraining: run }, client: { buildDataset },
    t: (id, values) => id.endsWith('.complexity') ? id + values?.maxBefore : id,
  });
  const view = renderWithHost(<ModelStudio initialTab="optimize" projectId={7} />, host);
  fireEvent.click(screen.getByText(key('browser')));
  fireEvent.click(next());
  return { view, buildDataset, run };
}

async function start() {
  fireEvent.change(screen.getByLabelText(key('examples')), { target: { files: [file(rows)] } });
  fireEvent.click(next());
  fireEvent.click(await screen.findByRole('button', { name: key('train') }));
}

it('regression: a whole-agent sample cannot replace any missing per-arm measurement', async () => {
  const sampled = { ...report, sampledPeakAgentBytes: 2048 };
  const { view } = open(vi.fn().mockResolvedValue({ report: sampled }));
  await start();
  expect(await screen.findByText(key('agentMemory'))).toBeTruthy();
  expect(screen.getByText(key('incomplete'))).toBeTruthy();
  expect(localVerdict({ ...sampled, evalRows: 30 })).toBe('incomplete');
  view.unmount();
});

it('regression: web training uses local splits and offers explicit downloads without uploading', async () => {
  const { view, buildDataset, run } = open(vi.fn().mockResolvedValue({ report, model: new ArrayBuffer(4) }));
  const save = vi.spyOn(view.host.files, 'saveBlob');
  await start();
  await screen.findByRole('table');
  expect(run.mock.calls[0]![0].eval).toHaveLength(1);
  expect(screen.getByText(key('incomplete'))).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(next());
  fireEvent.click(screen.getByRole('button', { name: key('model') }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.any(Blob), 'candidate.evermind'));
  expect(buildDataset).not.toHaveBeenCalled();
});

it('regression: cancellation and leaving the panel abort the process and ignore late replies', async () => {
  let finish!: (output: unknown) => void;
  const { view, run } = open(vi.fn(() => new Promise(resolve => { finish = resolve; })));
  await start();
  fireEvent.click(screen.getByRole('button', { name: key('stop') }));
  expect(run.mock.calls[0]![2].aborted).toBe(true);
  await act(async () => finish({ report }));
  expect(screen.queryByRole('table')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: key('train') }));
  view.unmount();
  expect(run.mock.calls[1]![2].aborted).toBe(true);
});

it('regression: retracting approval invalidates selected local evidence', async () => {
  open();
  fireEvent.click(screen.getByText('modelStudio.evidence.title'));
  const records = [1, 2].map(n => ({
    digest: String(n).repeat(64), revision: 'a'.repeat(40), maxBefore: n, maxAfter: 3, totalBefore: 3, totalAfter: 4, loopWarnings: 0,
  }));
  fireEvent.change(screen.getByLabelText('modelStudio.evidence.choose'), {
    target: { files: [file([{ kind: 'builderforce-evidence-v1', project: '7', records }])] },
  });
  const boxes = await screen.findAllByRole('checkbox');
  boxes.forEach(box => fireEvent.click(box));
  fireEvent.click(screen.getByText(key('useApproved')));
  expect(next().disabled).toBe(false);
  fireEvent.click(boxes[0]!);
  expect(next().disabled).toBe(true);
});

it('regression: rejects overlapping holdouts, invalid files and missing peak memory for review', async () => {
  await expect(prepareExperiment(rows, file(rows), undefined, 1)).rejects.toThrow();
  await expect(prepareExperiment(file([{}]), undefined, undefined, 1)).rejects.toThrow();
  const plan = await prepareExperiment(rows.slice(1), file(rows.slice(0, 1)), undefined, 2);
  expect(plan.request.eval).toEqual(rows.slice(0, 1));
  expect(localVerdict({ ...report, evalRows: 50 })).toBe('incomplete');
  expect(localVerdict({ ...report, retrieval: report.candidate })).toBe('qualityDrop');
});

it('regression: clearing optional files restores the seeded model and automatic split', async () => {
  const { run } = open();
  const picker = screen.getByLabelText(key('holdout'));
  fireEvent.change(picker, { target: { files: [{ name: 'single.jsonl', size: 0 }] } });
  fireEvent.click(screen.getByRole('button', { name: /single.jsonl/ }));
  await start();
  expect(run.mock.calls[0]![1]).toBeUndefined();
  expect(run.mock.calls[0]![0].eval).toHaveLength(1);
});

it('regression: exported comparison hashes splits and artifacts without disclosing prompts', async () => {
  vi.stubGlobal('crypto', webcrypto);
  try {
    const plan = await prepareExperiment(rows, undefined, undefined, 1);
    const blob = await comparisonFile(plan, {
      report, base: new ArrayBuffer(2), model: new ArrayBuffer(3), adapter: new ArrayBuffer(4),
    });
    const raw = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob);
    });
    const { hashes, decision, artifactBytes } = JSON.parse(raw);
    expect(artifactBytes).toEqual({ base: 2, model: 3, adapter: 4 });
    expect(decision).toBe('incomplete');
    expect(new Set(Object.values(hashes)).size).toBe(5);
    expect(hashes.model).toMatch(/^[a-f0-9]{64}$/);
    expect(raw).not.toContain('answer');
    expect(raw).not.toContain('instruction');
  } finally { vi.unstubAllGlobals(); }
});

it.each(['en', 'de', 'es', 'fr', 'zh'])('resolves local training labels in %s', locale => {
  const path = resolve(import.meta.dirname, '../../../../../frontend/src/i18n/messages', locale + '.json');
  const labels = JSON.parse(readFileSync(path, 'utf8')).modelStudio.container;
  for (const id of 'mode notebook browser title privacy seed checkpoint help examples useApproved approved holdout epochs fresh train running stop steps agentMemory incomplete keep base adapter model report saveFailed invalid failed stopped'.split(' ')) {
    expect(labels[id], id).toBeTruthy();
  }
});
