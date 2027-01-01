import { fireEvent, screen } from '@testing-library/react';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { renderWithHost } from '../../testing/testHost.test-util';
import { advise, coachingSummary, historyFor, remember } from '../../engine/trainingLessons';
import type { ContainerReport } from '../../engine/containerTypes';
import { ContainerPanel } from './ContainerPanel';

const row = (instruction: string) => ({ instruction, output: 'private example' });
const request = { train: [row('private train')], eval: [row('private holdout')], epochs: 2 };
const plan = { request };
const controller = new AbortController();
const coach = { id: 'local/model', recommend: async () => '3' };
const measures = { loadMs: 4, latencyMs: 5, tokensPerSec: 6, rougeL: 0.1 };
function report(epochs: number, rougeL: number): ContainerReport {
  return {
    version: 1, baseKind: 'seeded', device: 'cpu', seed: 1, adapterSeed: 2, learningRate: 0.005,
    rank: 4, alpha: 8, trainRows: 1, evalRows: 1, trainableParams: 32, baseParams: 100,
    training: { epochs, steps: 3, tokens: 48, tokensPerSec: 48, wallMs: 1000, finalLoss: 1, cancelled: false },
    baseline: measures, retrieval: { ...measures, rougeL: 0.2 }, candidate: { ...measures, rougeL },
  };
}

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('uses numeric evidence only, requires approval, and supports undo without deleting results', async () => {
  const recommend = vi.fn(async (_summary: string) => '3');
  const run = vi.fn().mockResolvedValue({ report: report(3, 0.5) });
  renderWithHost(<ContainerPanel projectId={5} run={run} coach={{ ...coach, recommend }} />);
  const key = (id: string) => 'modelStudio.container.' + id;
  const next = () => fireEvent.click(screen.getByRole('button', { name: 'modelStudio.optimize.next' }));
  next();
  expect(screen.queryByText(key('useApproved'))).toBeNull();
  function upload(label: string, rows: typeof request.train) {
    const body = JSON.stringify(rows[0]);
    const file = { size: body.length, name: 'private.jsonl', text: async () => body };
    fireEvent.change(screen.getByLabelText(key(label)), { target: { files: [file] } });
  }
  upload('examples', request.train);
  upload('holdout', request.eval);
  next();
  const apply = await screen.findByRole('checkbox', { name: key('applySuggestion') });
  expect((apply as HTMLInputElement).checked).toBe(false);
  expect(JSON.parse(recommend.mock.calls[0]![0])).toEqual({
    trainRows: 1, evalRows: 1, epochs: 2, priorRuns: 0, lastEpochs: 0,
    baselineBps: 0, retrievalBps: 0, candidateBps: 0, recommendedEpochs: 2,
  });
  fireEvent.click(apply);
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: key('train') }));
  const undo = await screen.findByText(key('undoLesson'));
  expect(run.mock.calls[0]![0].epochs).toBe(3);
  expect(localStorage.length).toBe(1);
  expect(JSON.stringify(localStorage)).not.toMatch(/private|local\/model/);
  fireEvent.click(undo);
  expect(localStorage.length).toBe(0);
  expect(screen.getByText(key('undone'))).toBeTruthy();
  expect(screen.getByText(key('incomplete'))).toBeTruthy();
});

it('isolates the coach, project, base and ordered split and restores the last better setting after regression', async () => {
  const read = () => historyFor(coach, 4, plan);
  const initial = await read();
  const first = remember(initial, plan, report(2, 0.6))!;
  expect(first.regressed).toBe(false);
  const secondPlan = { request: { ...request, epochs: 4 } };
  const worse = remember(await read(), secondPlan, report(4, 0.4))!;
  expect(worse.regressed).toBe(true);
  expect(worse.next).toBe(2);
  expect(first.undo()).toBe(false);
  expect(coachingSummary(plan, await read())).toMatchObject({ priorRuns: 2, lastEpochs: 4, candidateBps: 4000 });
  expect(worse.undo()).toBe(true);
  expect(coachingSummary(plan, await read())).toMatchObject({ priorRuns: 1, candidateBps: 6000 });
  expect((await historyFor({ ...coach, id: 'other' }, 4, plan)).rows).toEqual([]);
  expect((await historyFor(coach, 5, plan)).rows).toEqual([]);
  expect((await historyFor(coach, 4, { ...plan, base: new ArrayBuffer(1) })).rows).toEqual([]);
  expect((await historyFor(coach, 4, { request: { ...request, eval: [row('different')] } })).rows).toEqual([]);
});

it('rejects malformed observations and untrusted suggestions without blocking local training', async () => {
  const history = await historyFor(coach, 4, plan);
  const cancelled = report(2, 0.9);
  cancelled.training.cancelled = true;
  for (const invalid of [cancelled, report(1, 0.5), report(2, NaN), report(2, -1)]) {
    expect(remember(history, plan, invalid)).toBeUndefined();
  }
  expect(localStorage.length).toBe(0);
  for (const output of ['0', '9', '-1', '3 epochs', '1.5', '']) {
    const advice = await advise({ ...coach, recommend: async () => output }, 4, plan, controller.signal);
    expect(advice).toMatchObject({ suggestion: 2, fallback: true });
  }
  localStorage.setItem(history.key!, '[{"epochs":99}]');
  expect((await historyFor(coach, 4, plan)).rows).toEqual([]);
});

it('regression: a training history that cannot be read is reported, and training goes on without it', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const blocked = new Error('storage is blocked');
  vi.stubGlobal('localStorage', { getItem: () => { throw blocked; }, clear: () => undefined });
  expect(await historyFor(coach, 4, plan)).toEqual({ rows: [] });
  expect(warned).toHaveBeenCalledWith(expect.stringContaining('training history'), blocked);
  warned.mockRestore();
});

it.each(['en', 'de', 'es', 'fr', 'zh'])('resolves coaching labels in %s', locale => {
  const path = resolve(import.meta.dirname, '../../../../../frontend/src/i18n/messages', locale + '.json');
  const labels = JSON.parse(readFileSync(path, 'utf8')).modelStudio.container;
  for (const key of 'coachPrivacy asking fallback suggestion applySuggestion undone regressed learned undoLesson notSaved exhausted'.split(' ')) {
    expect(labels[key], key).toBeTruthy();
  }
});
it('refits the local epoch policy after a loss and undo and rejects repeating a failed recommendation', async () => {
  const read = () => historyFor(coach, 4, plan);
  const first = remember(await read(), plan, report(2, 0.6))!;
  expect(first.next).toBe(2);
  const loss = remember(await read(), plan, report(2, 0))!;
  expect(loss.next).toBe(3);
  const advice = await advise({ ...coach, recommend: async () => '2' }, 4, plan, new AbortController().signal);
  expect(advice).toMatchObject({ fallback: true, suggestion: 3 });
  expect(loss.undo()).toBe(true);
  expect(coachingSummary(plan, await read()).recommendedEpochs).toBe(2);
});

it('stops recommending or contacting a coach when all eight settings have failed', async () => {
  for (let epochs = 1; epochs <= 8; epochs++) {
    const history = await historyFor(coach, 4, plan);
    remember(history, { request: { ...request, epochs } }, report(epochs, 0));
  }
  const recommend = vi.fn(async () => '2');
  const advice = await advise({ ...coach, recommend }, 4, plan, new AbortController().signal);
  expect(advice.suggestion).toBe(0);
  expect(recommend).not.toHaveBeenCalled();
});
