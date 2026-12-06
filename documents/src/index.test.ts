import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import {
  DOCUMENT_OUTCOME_HEADER, DocumentErrorBodySchema, ExtractResultSchema, MAX_DOCUMENT_UPLOAD_BYTES, MAX_MARKDOWN_CHARS, MAX_XLSX_ROWS,
  RENDER_CONTENT_TYPES, encodeDocumentRequest,
} from '@builderforce/document-contract';
import { createDocumentsApp } from './index';

const app = createDocumentsApp();

/** POST a request the way the api's client does: the envelope in the header, content and bytes in the body. */
async function post(path: string, request: object, bytes?: Uint8Array): Promise<Response> {
  const { headers, body } = encodeDocumentRequest(request, bytes);
  return app.request(path, { method: 'POST', headers, body }, {});
}

const bytesOf = async (res: Response): Promise<Uint8Array> => new Uint8Array(await res.arrayBuffer());
const errorOf = async (res: Response) => DocumentErrorBodySchema.parse(await res.json());

const docx = (text: string): Uint8Array => zipSync({
  '[Content_Types].xml': strToU8('<Types/>'),
  'word/document.xml': strToU8(`<w:document><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`),
});

describe('GET /health', () => {
  it('answers ok and reports the deployed commit', async () => {
    const res = await app.request('/health', {}, { GIT_SHA: 'abc123' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', service: 'documents', commit: 'abc123' });
  });
});

describe('POST /render', () => {
  it('writes a .docx from markdown', async () => {
    const res = await post('/render', { format: 'docx', title: 'Plan', content: { markdown: '# Plan\n\nHello world' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe(RENDER_CONTENT_TYPES.docx);
    expect(strFromU8(unzipSync(await bytesOf(res))['word/document.xml']!)).toContain('Hello world');
  });

  it('writes a .pdf from blocks', async () => {
    const res = await post('/render', { format: 'pdf', title: 'Invoice', content: { blocks: [{ kind: 'paragraph', text: 'Total due' }] } });
    expect(res.status).toBe(200);
    expect(strFromU8((await bytesOf(res)).subarray(0, 5))).toBe('%PDF-');
  });

  it('writes an .xlsx from sheets', async () => {
    const res = await post('/render', { format: 'xlsx', content: { sheets: [{ title: 'Costs', columns: ['Team', 'Cost'], rows: [['Core', 12]] }] } });
    expect(res.status).toBe(200);
    expect(Object.keys(unzipSync(await bytesOf(res)))).toContain('xl/worksheets/sheet1.xml');
  });

  it('writes a .pptx from a deck description', async () => {
    const res = await post('/render', {
      format: 'pptx',
      content: { slides: { layout: 'LAYOUT_16x9', slides: [{ background: 'FFFFFF', elements: [{ type: 'text', content: 'Hello', options: { x: 1, y: 1, w: 4, h: 1 } }] }] } },
    });
    expect(res.status).toBe(200);
    expect(Object.keys(unzipSync(await bytesOf(res)))).toContain('ppt/slides/slide1.xml');
  });

  it('edits the source .docx when useSource carries its bytes', async () => {
    const res = await post('/render', { format: 'docx', useSource: true, content: { markdown: 'Rewritten body' } }, docx('Original'));
    expect(res.status).toBe(200);
    expect(strFromU8(unzipSync(await bytesOf(res))['word/document.xml']!)).toContain('Rewritten body');
  });

  it('answers DOCX_SOURCE_UNUSABLE (422) for a source that is not a .docx', async () => {
    const res = await post('/render', { format: 'docx', useSource: true, content: { markdown: 'x' } }, strToU8('not a zip'));
    expect(res.status).toBe(422);
    expect((await errorOf(res)).code).toBe('DOCX_SOURCE_UNUSABLE');
  });

  it('enforces the markdown cap', async () => {
    const res = await post('/render', { format: 'docx', content: { markdown: 'x'.repeat(MAX_MARKDOWN_CHARS + 1) } });
    expect(res.status).toBe(413);
    expect((await errorOf(res)).code).toBe('MARKDOWN_TOO_LARGE');
  });

  it('enforces the row cap', async () => {
    const rows = Array.from({ length: MAX_XLSX_ROWS + 1 }, () => [1]);
    const res = await post('/render', { format: 'xlsx', content: { sheets: [{ columns: ['A'], rows }] } });
    expect(res.status).toBe(413);
    expect((await errorOf(res)).code).toBe('TOO_MANY_ROWS');
  });

  it('refuses a request that does not match its schema (INVALID_REQUEST, 400)', async () => {
    const res = await post('/render', { format: 'gif', content: { markdown: 'x' } });
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('INVALID_REQUEST');
  });

  it('refuses a request with no x-document-request header', async () => {
    const res = await app.request('/render', { method: 'POST', body: new Uint8Array([1, 2, 3]) }, {});
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('INVALID_REQUEST');
  });
});

describe('POST /watermark', () => {
  it('stamps a text document and reports the outcome', async () => {
    const res = await post('/watermark', { mime: 'text/plain', label: 'Acme Capital', context: 'Series A' }, strToU8('terms'));
    expect(res.status).toBe(200);
    expect(res.headers.get(DOCUMENT_OUTCOME_HEADER)).toBe('stamped');
    expect(strFromU8(await bytesOf(res))).toContain('shared with Acme Capital');
  });

  it('stamps every page of a PDF', async () => {
    const source = await PDFDocument.create();
    source.addPage();
    const res = await post('/watermark', { mime: 'application/pdf', label: 'Acme Capital' }, await source.save());
    expect(res.status).toBe(200);
    expect(res.headers.get(DOCUMENT_OUTCOME_HEADER)).toBe('stamped');
    expect((await PDFDocument.load(await bytesOf(res))).getPageCount()).toBe(1);
  });

  it('returns a mime it cannot stamp untouched, marked not-applicable', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const res = await post('/watermark', { mime: 'image/png', label: 'Acme Capital' }, png);
    expect(res.headers.get(DOCUMENT_OUTCOME_HEADER)).toBe('not-applicable');
    expect(await bytesOf(res)).toEqual(png);
  });

  it('answers WATERMARK_UNREADABLE (422) for a PDF that cannot carry the stamp', async () => {
    const res = await post('/watermark', { mime: 'application/pdf', label: 'Acme Capital' }, strToU8('%PDF-1.4 not really'));
    expect(res.status).toBe(422);
    expect((await errorOf(res)).code).toBe('WATERMARK_UNREADABLE');
  });

  it('refuses a document over the upload ceiling (WATERMARK_TOO_LARGE, 413)', async () => {
    const res = await post('/watermark', { mime: 'text/plain', label: 'x' }, new Uint8Array(MAX_DOCUMENT_UPLOAD_BYTES + 1));
    expect(res.status).toBe(413);
    expect((await errorOf(res)).code).toBe('WATERMARK_TOO_LARGE');
  });

  it('refuses an empty label', async () => {
    const res = await post('/watermark', { mime: 'text/plain', label: '' }, strToU8('terms'));
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('INVALID_REQUEST');
  });
});

describe('POST /extract', () => {
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  it('reads a .docx and lists its zip entries', async () => {
    const res = await post('/extract', { mediaType: DOCX }, docx('Hello Resume'));
    expect(res.status).toBe(200);
    const result = ExtractResultSchema.parse(await res.json());
    expect(result).toMatchObject({ status: 'text', text: 'Hello Resume' });
    expect(result.zipEntries).toContain('word/document.xml');
  });

  it('answers no-text for a .docx with no text', async () => {
    const result = ExtractResultSchema.parse(await (await post('/extract', { mediaType: DOCX }, docx(''))).json());
    expect(result.status).toBe('no-text');
  });

  it('answers unreadable (not an error) for bytes that are not a document', async () => {
    const res = await post('/extract', { mediaType: 'application/pdf' }, strToU8('%PDF-1.4 this is not a pdf'));
    expect(res.status).toBe(200);
    expect(ExtractResultSchema.parse(await res.json()).status).toBe('unreadable');
  });

  it('answers unreadable for a media type it cannot extract, with no zipEntries for a non-zip', async () => {
    const result = ExtractResultSchema.parse(await (await post('/extract', { mediaType: 'image/png' }, new Uint8Array([1, 2, 3]))).json());
    expect(result.status).toBe('unreadable');
    expect(result.zipEntries).toBeUndefined();
  });
});
