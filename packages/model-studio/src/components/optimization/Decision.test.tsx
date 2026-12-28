import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it, vi } from 'vitest';
import { ModelStudio } from '../../ModelStudio';
import { assessment, readReport } from '../../engine/optimization';
import { dataset, job, report } from '../../testing/optimization.test-util';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';

const run = { ...job, output_artifact_id: 'adapter' };
const result = { ...report, artifactId: 'adapter', knowledgeDigest: 'a'.repeat(64), evalDigest: 'b'.repeat(64),
  artifactDigest: 'c'.repeat(64), retrieval: report.baseline };
const key = (id: string) => 'modelStudio.optimize.' + id;

it('regression: rejects incomplete, mismatched and malformed retrieval reports and strips unrecognized fields', () => {
  for (const patch of [{ artifactId: 'other' }, { retrieval: undefined }, { retrieval: {} },
    { evalDigest: 'invalid' }, { artifactDigest: null }, { knowledgeDigest: 0 }]) {
    expect(readReport(JSON.stringify({ ...result, ...patch }), run)).toBeNull();
  }
  const clean = readReport(JSON.stringify({ ...result, retrieval: { ...result.retrieval, hidden: 'secret' } }), run);
  expect(clean?.evidence?.retrieval).toEqual(report.baseline);
  expect(assessment(clean!)).toBe('insufficient');
  expect(assessment(readReport(JSON.stringify({ ...result, retrieval: result.candidate }), run)!)).toBe('qualityDrop');
});

it('regression: reassembles a split report and exports the bound comparison without registering an adapter', async () => {
  const json = JSON.stringify({ ...result, baseline: { ...result.baseline, latencyMs: 300.1234567890123, loadMs: 500.1234567890123 }, device: 'a'.repeat(256) });
  let current = run;
  const registerArtifact = vi.fn();
  const host = makeTestHost({ client: {
    listDatasets: async () => [dataset], listTrainingJobs: async () => [current], registerArtifact,
    journeySpans: async () => [{ traceId: 'trace', kind: 'own_model.train', ts: '', durationMs: 5, error: null,
      attributes: { optimizationV1: json.slice(0, 1024), optimizationV1Tail: json.slice(1024) } }],
  } });
  expect(json.length).toBeGreaterThan(1024);
  const save = vi.spyOn(host.files, 'saveBlob');
  renderWithHost(<ModelStudio initialTab="optimize" projectId={7} />, host);
  await screen.findByRole('option', { name: /run$/ });
  fireEvent.change(screen.getByLabelText(key('resume')), { target: { value: job.id } });
  await screen.findByRole('table');
  expect(screen.getByText(key('retrieval'))).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: key('next') }));
  expect(screen.getByText(result.artifactDigest)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: key('save') }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.any(Blob), 'optimization.json'));
  expect(registerArtifact).not.toHaveBeenCalled();
  current = { ...run, output_artifact_id: 'replacement' };
  fireEvent.click(screen.getByRole('button', { name: key('refresh') }));
  await screen.findByText(key('unavailable'));
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByText(result.artifactDigest)).toBeNull();
});

it.each(['en', 'de', 'es', 'fr', 'zh'])('resolves all decision labels in %s', locale => {
  const path = resolve(import.meta.dirname, '../../../../../frontend/src/i18n/messages', locale + '.json');
  const labels = JSON.parse(readFileSync(path, 'utf8')).modelStudio.optimize;
  for (const id of ['decision', 'retrieval', 'grounded', 'policy', 'noGain', 'insufficient',
    'knowledgeHash', 'evalHash', 'adapterHash', 'feedback', 'exportModel']) expect(labels[id], id).toBeTruthy();
});

it.each([false, true])('regression: select the new dataset unless the user switched during upload (%s)', async switched => {
  let finish!: () => void;
  const delay = new Promise<void>(resolve => { finish = resolve; });
  const prior = { ...dataset, id: 'prior', name: 'Prior' };
  let built = false;
  const host = makeTestHost({ role: 'developer', client: {
    listTrainingJobs: async () => [],
    listDatasets: async () => built ? [dataset, prior] : [prior],
    buildDataset: vi.fn().mockImplementation(async () => {
      await delay;
      built = true;
      return { ...dataset, manifest: { rows: 2, trainRows: 1, evalRows: 1 } };
    }),
  }, t: (id, params) => id.endsWith('.complexity') ? id + params?.maxBefore : id });
  renderWithHost(<ModelStudio initialTab="optimize" projectId={7} />, host);
  const next = () => screen.getByRole('button', { name: key('next') }) as HTMLButtonElement;
  for (const [id, value] of [['repo', report.baseRepo], ['revision', report.baseRevision]] as const) {
    fireEvent.change(screen.getByLabelText(key(id)), { target: { value } });
  }
  await waitFor(() => expect(next().disabled).toBe(false));
  fireEvent.click(next());
  const label = (id: string) => 'modelStudio.evidence.' + id;
  fireEvent.click(screen.getByText(label('title')));
  const text = JSON.stringify({ kind: 'builderforce-evidence-v1', project: '7', records: [1, 2].map(maxBefore => ({
    digest: String(maxBefore).repeat(64), revision: report.baseRevision, maxBefore, maxAfter: 1,
    totalBefore: 4, totalAfter: 2, loopWarnings: null,
  })) });
  fireEvent.change(screen.getByLabelText(label('choose')), { target: { files: [{ size: text.length, text: async () => text }] } });
  for (const box of await screen.findAllByRole('checkbox')) fireEvent.click(box);
  fireEvent.change(screen.getByLabelText(label('datasetName')), { target: { value: dataset.name } });
  fireEvent.click(screen.getByRole('button', { name: label('build') }));
  if (switched) fireEvent.change(screen.getByLabelText(key('dataset')), { target: { value: prior.id } });
  await act(async () => { finish(); await delay; });
  await waitFor(() => expect((screen.getByLabelText(key('dataset')) as HTMLSelectElement).value)
    .toBe(switched ? prior.id : dataset.id));
  expect(next().disabled).toBe(false);
});
