import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { ModelStudioHostProvider } from '../../host/ModelStudioHost';
import { EvidencePanel } from './EvidencePanel';

const packet = JSON.stringify({
  kind: 'builderforce-evidence-v1', project: '8',
  records: [{
    digest: '1'.repeat(64), revision: '2'.repeat(40),
    maxBefore: 3, maxAfter: 4, totalBefore: 5, totalAfter: 6, loopWarnings: 1,
  }],
});
const name = (key: string) => 'modelStudio.evidence.' + key;
const choose = (text: string) => fireEvent.change(screen.getByLabelText(name('choose')), {
  target: { files: [{ size: text.length, text: async () => text }] },
});

it('regression: explicit approval precedes local export and never follows a project switch', async () => {
  const host = makeTestHost();
  const save = vi.spyOn(host.files, 'saveBlob');
  const view = renderWithHost(<EvidencePanel projectId={8} />, host);
  fireEvent.click(screen.getByText(name('title')));
  choose(packet);
  const approval = await screen.findByRole('checkbox');
  expect(screen.getByText(name('profile'))).toBeTruthy();
  const download = screen.getByRole('button', { name: name('export') }) as HTMLButtonElement;
  expect(download.disabled).toBe(true);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(approval);
  fireEvent.click(download);
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.any(Blob), 'engineering-examples.jsonl'));
  view.rerender(<ModelStudioHostProvider host={host}><EvidencePanel projectId={9} /></ModelStudioHostProvider>);
  fireEvent.click(screen.getByText(name('title')));
  expect(screen.queryByRole('checkbox')).toBeNull();
  choose(packet);
  expect((await screen.findByRole('alert')).textContent).toBe(name('invalid'));
  expect(save).toHaveBeenCalledOnce();
});

async function prepareUpload(role: 'developer' | 'viewer', buildDataset = vi.fn()) {
  const onBuilt = vi.fn();
  const host = makeTestHost({
    role, client: { buildDataset },
    t: (key, values) => key === name('complexity') ? key + values?.maxBefore : key,
  });
  const view = renderWithHost(<EvidencePanel projectId={8} onBuilt={onBuilt} />, host);
  fireEvent.click(screen.getByText(name('title')));
  const archive = JSON.parse(packet);
  archive.records = [1, 2, 3].map(maxBefore => ({
    ...archive.records[0], digest: String(maxBefore).repeat(64), maxBefore,
  }));
  choose(JSON.stringify(archive));
  const approvals = await screen.findAllByRole('checkbox');
  const button = screen.getByRole('button', { name: name('build') }) as HTMLButtonElement;
  const field = screen.getByLabelText(name('datasetName'));
  expect(screen.getByText(name('disclosure'))).toBeTruthy();
  fireEvent.click(approvals[0]!);
  fireEvent.change(field, { target: { value: '  Evaluation  ' } });
  expect(button.disabled).toBe(true);
  fireEvent.click(approvals[2]!);
  expect(buildDataset).not.toHaveBeenCalled();
  return { ...view, onBuilt, button, field, buildDataset };
}

it('regression: a viewer can export locally but cannot upload approved examples', async () => {
  const { button, buildDataset } = await prepareUpload('viewer');
  expect(button.disabled).toBe(true);
  expect(button.title).toBe('common.requiresDeveloperRole');
  fireEvent.click(button);
  expect(buildDataset).not.toHaveBeenCalled();
  expect((screen.getByRole('button', { name: name('export') }) as HTMLButtonElement).disabled).toBe(false);
});

it('regression: an explicit named build sends only the approved examples once', async () => {
  let complete!: () => void;
  const response = new Promise(resolve => { complete = () => resolve({ id: 'ds-id', project_id: 8, manifest: { rows: 2, trainRows: 1, evalRows: 1 } }); });
  const { button, field, onBuilt, buildDataset } = await prepareUpload('developer', vi.fn().mockReturnValue(response));
  fireEvent.change(field, { target: { value: '  ' } });
  expect(button.disabled).toBe(true);
  fireEvent.change(field, { target: { value: '  Evaluation  ' } });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(buildDataset).toHaveBeenCalledOnce();
  expect(buildDataset).toHaveBeenCalledWith({
    projectId: 8, source: 'canvas-import', name: 'Evaluation', seed: expect.any(String), evalRatio: 0.2,
    options: { examples: [1, 3].map(maxBefore => ({
      instruction: name('question'), input: name('complexity') + maxBefore + ' ' + name('copies'), output: name('profile'),
    })) },
  });
  expect(onBuilt).not.toHaveBeenCalled();
  await act(async () => { complete(); await response; });
  expect(onBuilt).toHaveBeenCalledOnce();
  expect(onBuilt).toHaveBeenCalledWith('ds-id');
  expect(button.disabled).toBe(true);
  expect(screen.getByText(name('built'))).toBeTruthy();
});

it('regression: a created dataset with an empty holdout cannot be selected or submitted again', async () => {
  const build = vi.fn().mockResolvedValue({
    id: 'ds-id', project_id: 8, manifest: { rows: 2, trainRows: 2, evalRows: 0 },
  });
  const { button, onBuilt } = await prepareUpload('developer', build);
  fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe(name('unexpectedSplit'));
  expect(onBuilt).not.toHaveBeenCalled();
  expect(button.disabled).toBe(true);
  expect(screen.queryByText(name('built'))).toBeNull();
});

it('regression: a failed build can retry and a late response cannot select a dataset in another project', async () => {
  const build = vi.fn().mockRejectedValueOnce(new Error('private detail')).mockResolvedValueOnce({ id: 'ds-id', project_id: 8 });
  const { button, host, rerender, onBuilt } = await prepareUpload('developer', build);
  fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe(name('buildFailed'));
  fireEvent.click(button);
  rerender(<ModelStudioHostProvider host={host}><EvidencePanel projectId={9} onBuilt={onBuilt} /></ModelStudioHostProvider>);
  await act(async () => { await Promise.resolve(); });
  expect(build).toHaveBeenCalledTimes(2);
  expect(onBuilt).not.toHaveBeenCalled();
});
