import { fireEvent, screen, waitFor } from '@testing-library/react';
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
