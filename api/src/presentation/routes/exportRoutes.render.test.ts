import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 5);
    c.set('segmentId', 'seg');
    c.set('role', 'developer');
    await next();
  },
}));

import { createExportRoutes } from './exportRoutes';
import type { HonoEnv } from '../../env';
import { fakeDocumentsPort, type FakeDocumentsPort } from '../../application/documents/fakeDocumentsPort.test-util';
import { ServiceUnavailableError } from '../../domain/shared/errors';
import { DocumentError, DocxSourceUnusableError, MAX_XLSX_ROWS } from '@builderforce/document-contract';

function app(fake: FakeDocumentsPort) {
  const root = new Hono<HonoEnv>();
  root.use('*', async (c, next) => { c.set('documents', fake); await next(); });
  root.onError((err, c) => c.json({ error: err.name }, err.name === 'ServiceUnavailableError' ? 503 : 500));
  root.route('/', createExportRoutes());
  return root;
}

const post = (router: Hono<HonoEnv>, path: string, body: unknown, env: Record<string, unknown> = {}) =>
  router.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, env);

const XLSX_CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

describe('POST /docx', () => {
  it('renders a regenerated docx with the sanitised theme and slug filename', async () => {
    const fake = fakeDocumentsPort();
    const res = await post(app(fake), '/docx', { markdown: ' # Hi ', title: 'My Doc', theme: { accent: '#aabbcc', font: 'comic' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain(DOCX_CT);
    expect(res.headers.get('content-disposition')).toContain('my-doc.docx');
    expect(fake.renders[0]!.request).toEqual({
      format: 'docx', title: 'My Doc', theme: { accent: '#aabbcc' }, content: { markdown: '# Hi' },
    });
  });

  it('answers 400 for a missing body and 403 for another workspace’s source key', async () => {
    const fake = fakeDocumentsPort();
    expect((await post(app(fake), '/docx', { markdown: '  ' })).status).toBe(400);
    const foreign = await post(app(fake), '/docx', { markdown: 'x', sourceFileKey: '9/file.docx' });
    expect(foreign.status).toBe(403);
    expect(fake.renders).toHaveLength(0);
  });

  it('edits the imported source when one is found', async () => {
    const fake = fakeDocumentsPort();
    const uploads = { get: async () => ({ size: 3, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }) };
    const res = await post(app(fake), '/docx', { markdown: 'body', sourceFileKey: '5/a.docx' }, { UPLOADS: uploads });
    expect(res.status).toBe(200);
    expect(fake.renders).toHaveLength(1);
    expect(fake.renders[0]!.request).toEqual({ format: 'docx', useSource: true, content: { markdown: 'body' } });
    expect(fake.renders[0]!.source).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('regression: a docx whose source is unusable regenerates', async () => {
    const fake = fakeDocumentsPort({
      render: async (request) => {
        if ('useSource' in request && request.useSource) throw new DocxSourceUnusableError();
        return new TextEncoder().encode('regenerated');
      },
    });
    const uploads = { get: async () => ({ size: 3, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }) };
    const res = await post(app(fake), '/docx', { markdown: 'body', title: 'T', theme: { density: 'compact' }, sourceFileKey: '5/a.docx' }, { UPLOADS: uploads });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('regenerated');
    expect(fake.renders).toHaveLength(2);
    expect(fake.renders[1]!.request).toEqual({
      format: 'docx', title: 'T', theme: { density: 'compact' }, content: { markdown: 'body' },
    });
    expect(fake.renders[1]!.source).toBeUndefined();
  });
});

describe('POST /pdf', () => {
  it('sends the pdf request with subtitle, footer and theme', async () => {
    const fake = fakeDocumentsPort();
    const res = await post(app(fake), '/pdf', { markdown: 'x', title: 'R', subtitle: ' Sub ', footer: '', theme: { secondary: '112233' } });
    expect(res.status).toBe(200);
    expect(fake.renders[0]!.request).toEqual({
      format: 'pdf', title: 'R', subtitle: 'Sub', theme: { secondary: '112233' }, content: { markdown: 'x' },
    });
  });
});

describe('POST /pptx', () => {
  it('renders the deck from markdown', async () => {
    const fake = fakeDocumentsPort();
    const res = await post(app(fake), '/pptx', { markdown: '# A', title: 'Deck' });
    expect(res.status).toBe(200);
    expect(fake.renders[0]!.request).toEqual({ format: 'pptx', title: 'Deck', content: { markdown: '# A' } });
  });

  it('regression: a failed slide render answers 400 with the message', async () => {
    const fake = fakeDocumentsPort({ render: async () => { throw new DocumentError('RENDER_FAILED', 'bad slide', 400); } });
    const res = await post(app(fake), '/pptx', { markdown: '# A' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad slide' });
  });

  it('regression: an unreachable documents service is not reported as a 400 render failure', async () => {
    const fake = fakeDocumentsPort({ render: async () => { throw new ServiceUnavailableError('down'); } });
    const res = await post(app(fake), '/pptx', { markdown: '# A' });
    expect(res.status).toBe(503);
  });
});

describe('POST /xlsx', () => {
  it('regression: xlsx exports are rendered by the documents port', async () => {
    const fake = fakeDocumentsPort();
    const res = await post(app(fake), '/xlsx', { columns: ['a', 'b'], rows: [[1, { x: 1 }], 'bad'], title: 'Sheet One' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain(XLSX_CT);
    expect(res.headers.get('content-disposition')).toContain('sheet-one.xlsx');
    expect(fake.renders[0]!.request).toEqual({
      format: 'xlsx',
      content: { sheets: [{ title: 'Sheet One', columns: ['a', 'b'], rows: [[1, '{"x":1}'], [null, null]] }] },
    });
  });

  it('requires columns', async () => {
    const res = await post(app(fakeDocumentsPort()), '/xlsx', { rows: [] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'columns are required' });
  });

  it('regression: the row cap still answers too many rows', async () => {
    const fake = fakeDocumentsPort();
    const res = await post(app(fake), '/xlsx', { columns: ['a'], rows: new Array(MAX_XLSX_ROWS + 1).fill([1]) });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'too many rows' });
    expect(fake.renders).toHaveLength(0);
  });
});
