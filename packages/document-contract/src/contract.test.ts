import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_ERROR_CODES, DOCUMENT_ERROR_STATUS, DOCUMENT_REQUEST_HEADER, DeckSpecSchema, DocumentError, DocxSourceUnusableError,
  ExtractRequestSchema, ExtractResultSchema, MAX_MARKDOWN_CHARS, MAX_XLSX_ROWS, RENDER_FORMATS, RenderRequestSchema, WatermarkError,
  WatermarkRequestSchema, canWatermark, decodeDocumentRequest, encodeDocumentRequest, enforceRenderLimits, toErrorBody,
  type RenderRequest,
} from './index';

const thrown = (fn: () => unknown): unknown => {
  try { fn(); } catch (error) { return error; }
  return undefined;
};
const header = (encoded: { headers: Record<string, string> }): string => encoded.headers[DOCUMENT_REQUEST_HEADER]!;

describe('RenderRequestSchema', () => {
  const requests: RenderRequest[] = [
    { format: 'docx', title: 'Plan', theme: { accent: '#112233', font: 'serif', density: 'compact', columns: 2 }, content: { markdown: '# Hi' } },
    { format: 'docx', useSource: true, content: { markdown: 'body' } },
    { format: 'pdf', title: 'Invoice', subtitle: 'INV-1', footer: 'f', badge: { label: 'Due', value: '$5' }, theme: { accent: '112233', secondary: '#445566' }, content: { markdown: 'x' } },
    { format: 'pdf', content: { blocks: [{ kind: 'heading', level: 1, text: 'T' }, { kind: 'table', head: ['a'], rows: [['1']] }, { kind: 'code', lang: '', text: 'x' }] } },
    { format: 'pptx', title: 'Deck', content: { markdown: '## One' } },
    { format: 'pptx', content: { slides: { layout: 'LAYOUT_16x9', author: 'a', slides: [{ background: 'FFFFFF', notes: 'n', elements: [
      { type: 'text', content: [{ text: 'a', options: { bullet: true } }], options: { x: 1 } },
      { type: 'shape', shape: 'line', options: { x: 1 } },
      { type: 'table', rows: [[{ text: 'h' }]], options: {} },
      { type: 'chart', chartType: 'bar', data: [{ name: 's', labels: ['a'], values: [1] }], options: {} },
    ] }] } } },
    { format: 'xlsx', content: { sheets: [{ title: 'S', columns: ['A', 'B'], rows: [['x', 1], [null, true]] }] } },
  ];

  it.each(requests.map((request) => [request.format, request] as const))('round-trips a %s request unchanged', (_format, request) => {
    expect(RenderRequestSchema.parse(JSON.parse(JSON.stringify(request)))).toEqual(request);
  });

  it('covers every render format', () => {
    expect(new Set(requests.map((request) => request.format))).toEqual(new Set(RENDER_FORMATS));
  });

  it('rejects an unknown format, a bad theme colour and content the format cannot be written from', () => {
    expect(RenderRequestSchema.safeParse({ format: 'gif', content: { markdown: 'x' } }).success).toBe(false);
    expect(RenderRequestSchema.safeParse({ format: 'docx', theme: { accent: 'red' }, content: { markdown: 'x' } }).success).toBe(false);
    expect(RenderRequestSchema.safeParse({ format: 'xlsx', content: { markdown: 'x' } }).success).toBe(false);
  });

  it('caps a deck at MAX_DECK_SLIDES slides', () => {
    expect(DeckSpecSchema.safeParse({ slides: Array.from({ length: 201 }, () => ({ elements: [] })) }).success).toBe(false);
  });
});

describe('enforceRenderLimits', () => {
  it('refuses markdown over the cap and a sheet over the row cap, each with its own code', () => {
    const markdown: RenderRequest = { format: 'docx', content: { markdown: 'x'.repeat(MAX_MARKDOWN_CHARS + 1) } };
    expect(thrown(() => enforceRenderLimits(markdown))).toMatchObject({ code: 'MARKDOWN_TOO_LARGE', status: 413 });
    const rows: RenderRequest = { format: 'xlsx', content: { sheets: [{ columns: ['A'], rows: Array.from({ length: MAX_XLSX_ROWS + 1 }, () => [1]) }] } };
    expect(thrown(() => enforceRenderLimits(rows))).toMatchObject({ code: 'TOO_MANY_ROWS', status: 413 });
  });

  it('lets a request at the caps through', () => {
    expect(() => enforceRenderLimits({ format: 'docx', content: { markdown: 'x'.repeat(MAX_MARKDOWN_CHARS) } })).not.toThrow();
  });
});

describe('the other two requests', () => {
  it('round-trips a watermark request and bounds its label', () => {
    const request = { mime: 'application/pdf', label: 'Acme', context: 'Series A' };
    expect(WatermarkRequestSchema.parse(request)).toEqual(request);
    expect(WatermarkRequestSchema.parse({ mime: null, label: 'Acme' })).toEqual({ mime: null, label: 'Acme' });
    expect(WatermarkRequestSchema.safeParse({ mime: null, label: '' }).success).toBe(false);
  });

  it('round-trips an extract request and result', () => {
    expect(ExtractRequestSchema.parse({ mediaType: 'application/pdf' })).toEqual({ mediaType: 'application/pdf' });
    const result = { status: 'text', text: 'hi', zipEntries: ['word/document.xml'] };
    expect(ExtractResultSchema.parse(result)).toEqual(result);
    expect(ExtractResultSchema.safeParse({ status: 'weird' }).success).toBe(false);
  });
});

describe('errors', () => {
  it('gives every code a 4xx or the one 5xx, and names it on the error', () => {
    for (const code of DOCUMENT_ERROR_CODES) expect(DOCUMENT_ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
    expect(new DocumentError('TOO_MANY_ROWS', 'm').status).toBe(413);
  });

  it('maps WatermarkError and DocxSourceUnusableError to WATERMARK_* / DOCX_SOURCE_UNUSABLE and a {code,message} body', () => {
    const watermark = new WatermarkError('cannot stamp', 422, { cause: new Error('boom') });
    expect(toErrorBody(watermark)).toEqual({ code: 'WATERMARK_UNREADABLE', message: 'cannot stamp' });
    expect(watermark.cause).toBeInstanceOf(Error);
    expect(watermark.name).toBe('WatermarkError');
    expect(toErrorBody(new DocxSourceUnusableError('no body'))).toEqual({ code: 'DOCX_SOURCE_UNUSABLE', message: 'no body' });
    expect(new DocxSourceUnusableError().message).toBe('The source document could not be opened.');
  });
});

describe('canWatermark', () => {
  it('stamps text-shaped documents and PDFs only', () => {
    expect(canWatermark('application/pdf')).toBe(true);
    expect(canWatermark('text/markdown')).toBe(true);
    expect(canWatermark('application/json')).toBe(true);
    expect(canWatermark('image/png')).toBe(false);
    expect(canWatermark(null)).toBe(false);
  });
});

describe('transport', () => {
  it('carries a bytes-only request in the body and its envelope in the header', () => {
    const bytes = new Uint8Array([0, 1, 2, 255]);
    const encoded = encodeDocumentRequest({ mime: 'application/pdf', label: 'Acme' }, bytes);
    expect(encoded.body).toEqual(bytes);
    const decoded = decodeDocumentRequest(WatermarkRequestSchema, header(encoded), encoded.body);
    expect(decoded.request).toEqual({ mime: 'application/pdf', label: 'Acme' });
    expect(decoded.bytes).toEqual(bytes);
  });

  it('frames bulk content ahead of the bytes, including non-ASCII text', () => {
    const request: RenderRequest = { format: 'docx', useSource: true, title: 'Résumé — 日本語', content: { markdown: '# Ünïcode ✓\n'.repeat(5000) } };
    const bytes = new Uint8Array([9, 8, 7]);
    const encoded = encodeDocumentRequest(request, bytes);
    expect(header(encoded).length).toBeLessThan(500); // the 60k-character markdown is NOT in the header
    const decoded = decodeDocumentRequest(RenderRequestSchema, header(encoded), encoded.body);
    expect(decoded.request).toEqual(request);
    expect(decoded.bytes).toEqual(bytes);
  });

  it('frames content with no bytes (a plain /render)', () => {
    const request: RenderRequest = { format: 'xlsx', content: { sheets: [{ columns: ['A'], rows: [[1]] }] } };
    const encoded = encodeDocumentRequest(request);
    const decoded = decodeDocumentRequest(RenderRequestSchema, header(encoded), encoded.body);
    expect(decoded.request).toEqual(request);
    expect(decoded.bytes.length).toBe(0);
  });

  it('refuses a missing header, bad base64, a short frame and a schema miss as INVALID_REQUEST', () => {
    const invalid = { code: 'INVALID_REQUEST', status: 400 };
    expect(thrown(() => decodeDocumentRequest(WatermarkRequestSchema, null, new Uint8Array()))).toMatchObject(invalid);
    expect(thrown(() => decodeDocumentRequest(WatermarkRequestSchema, '%%%', new Uint8Array()))).toMatchObject(invalid);
    const frame = encodeDocumentRequest({ format: 'xlsx', content: { sheets: [] } });
    expect(thrown(() => decodeDocumentRequest(RenderRequestSchema, header(frame), new Uint8Array([0, 0])))).toMatchObject(invalid);
    expect(thrown(() => decodeDocumentRequest(RenderRequestSchema, header(frame), new Uint8Array([0, 0, 1, 0, 1])))).toMatchObject(invalid);
    const miss = encodeDocumentRequest({ mime: 1 });
    expect(thrown(() => decodeDocumentRequest(WatermarkRequestSchema, header(miss), miss.body))).toMatchObject(invalid);
  });
});
