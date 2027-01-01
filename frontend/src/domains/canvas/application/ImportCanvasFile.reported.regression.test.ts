// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { zipFiles } from '@/lib/zipFiles';

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', async (original) => ({
  ...(await original<object>()),
  recordedFailure: <T>(what: string, fallback: T) => (caught: unknown) => { report(what, caught); return fallback; },
}));

import { importCanvasFile } from './ImportCanvasFile';

it('regression: a file whose source bytes could not be kept still lands, and why is reported', async () => {
  const refused = new Error('upload failed');
  const word = zipFiles({ 'word/document.xml': '<w:body><w:p><w:r><w:t>Findings</w:t></w:r></w:p></w:body>' }, { level: 0 });
  const { objects } = await importCanvasFile(new File([new Uint8Array(word)], 'report.docx'), (key) => key, async () => { throw refused; });
  expect(objects[0]).toMatchObject({ kind: 'document', data: { fileName: 'report.docx' } });
  expect(report.mock.calls).toEqual([["Keeping an imported file's source bytes", refused]]);
});
