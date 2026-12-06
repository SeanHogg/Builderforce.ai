import { describe, expect, it } from 'vitest';
import { fakeDocumentsPort } from '../documents/fakeDocumentsPort.test-util';
import {
  EXPORT_FORMATS,
  renderExport,
  resolveExportFormat,
  serializeExport,
  type ExportResult,
  type TenantExportSource,
} from './exportSource';
import { downloadResponse } from './exportDownload';
import { listExportSources, getExportSource } from './exportSources';
import { TenantRole } from '../../domain/shared/types';

const RESULT: ExportResult = {
  filename: 'demo-2026-10-17',
  title: 'Demo',
  table: {
    columns: ['name', 'amount', 'when', 'meta'],
    rows: [
      ['Payments, "v2"', 12.5, new Date('2026-10-17T00:00:00.000Z'), { a: 1 }],
      [null, 0, null, null],
    ],
  },
};

describe('serializeExport — the ONE serialiser every source goes through', () => {
  const documents = fakeDocumentsPort();

  it('csv quotes every cell, doubles inner quotes, renders dates as ISO and objects as JSON', async () => {
    const csv = await serializeExport(RESULT, 'csv', 0, documents) as string;
    const [header, first, second] = csv.split('\n');
    expect(header).toBe('"name","amount","when","meta"');
    expect(first).toBe('"Payments, ""v2""","12.5","2026-10-17T00:00:00.000Z","{""a"":1}"');
    expect(second).toBe('"","0","",""');
  });

  it('html escapes markup and titles the document', async () => {
    const html = await serializeExport({ ...RESULT, table: { columns: ['x'], rows: [['<b>&</b>']] } }, 'html', 0, documents) as string;
    expect(html).toContain('<title>Demo</title>');
    expect(html).toContain('&lt;b&gt;&amp;&lt;/b&gt;');
  });

  it('xlsx sends one sheet from the table, or one per supplied sheet', async () => {
    const fake = fakeDocumentsPort();
    await serializeExport(RESULT, 'xlsx', 0, fake);
    expect(fake.renders[0]!.request).toEqual({
      format: 'xlsx',
      content: { sheets: [{
        title: 'Demo',
        columns: ['name', 'amount', 'when', 'meta'],
        rows: [['Payments, "v2"', 12.5, '2026-10-17T00:00:00.000Z', '{"a":1}'], [null, 0, null, null]],
      }] },
    });

    await serializeExport({
      ...RESULT,
      sheets: [{ title: 'A', columns: ['a'], rows: [[1]] }, { title: 'B', columns: ['b'], rows: [[2]] }],
    }, 'xlsx', 0, fake);
    expect(fake.renders[1]!.request).toEqual({
      format: 'xlsx',
      content: { sheets: [{ title: 'A', columns: ['a'], rows: [[1]] }, { title: 'B', columns: ['b'], rows: [[2]] }] },
    });
  });

  it('regression: xlsx exports are rendered by the documents port', async () => {
    const fake = fakeDocumentsPort();
    const bytes = await serializeExport(RESULT, 'xlsx', 0, fake);
    expect(fake.renders).toHaveLength(1);
    expect(bytes).toEqual(new TextEncoder().encode('fake-xlsx'));
  });

  it('regression: csv, html and json never call the documents port', async () => {
    const fake = fakeDocumentsPort();
    for (const format of ['csv', 'html', 'json'] as const) await serializeExport(RESULT, format, 0, fake);
    expect(fake.renders).toHaveLength(0);
  });

  it('json is the source snapshot when given, else a generic { columns, rows } envelope', async () => {
    expect(JSON.parse(await serializeExport({ ...RESULT, json: { members: [1] } }, 'json', 0, documents) as string)).toEqual({ members: [1] });
    const generic = JSON.parse(await serializeExport(RESULT, 'json', 0, documents) as string);
    expect(generic.columns).toEqual(['name', 'amount', 'when', 'meta']);
    expect(generic.generatedAt).toBe('1970-01-01T00:00:00.000Z');
  });
});

describe('resolveExportFormat', () => {
  const source = { formats: ['csv', 'json'] } as unknown as TenantExportSource;
  it('accepts a declared format and falls back to the first for anything else', () => {
    expect(resolveExportFormat(source, 'json')).toBe('json');
    expect(resolveExportFormat(source, 'xlsx')).toBe('csv');
    expect(resolveExportFormat(source, undefined)).toBe('csv');
  });
});

describe('renderExport / downloadResponse — the one download response', () => {
  it('names the file from the stem + format and saves it as an attachment, uncached', async () => {
    const res = await renderExport(RESULT, 'csv', 0, fakeDocumentsPort());
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="demo-2026-10-17.csv"');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('serves JSON inline so a script (or a browser tab) reads it like the old c.json body', async () => {
    const res = await renderExport(RESULT, 'json', 0, fakeDocumentsPort());
    expect(res.headers.get('content-disposition')).toBe('inline; filename="demo-2026-10-17.json"');
  });

  it('strips quotes and newlines from a filename so the header cannot be broken', () => {
    const res = downloadResponse('x', { filename: 'a"b\r\nc.txt', contentType: 'text/plain' });
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="abc.txt"');
  });

  it('carries route-specific headers and an explicit cache policy', () => {
    const res = downloadResponse(new Uint8Array([1, 2]), {
      filename: 'i.pdf', contentType: 'pdf', disposition: 'inline', cacheControl: 'private, no-store', headers: { 'x-extra': '1' },
    });
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('x-extra')).toBe('1');
  });
});

describe('the export-source registry', () => {
  const sources = listExportSources();

  it('has unique, namespaced ids that resolve back to their source', () => {
    const ids = sources.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of sources) {
      expect(s.id).toMatch(/^[a-z]+\.[a-z0-9-]+$/);
      expect(getExportSource(s.id)).toBe(s);
    }
  });

  it('declares only formats the renderer can produce, and an explicit gate for every tenant source', () => {
    for (const s of sources) {
      for (const f of s.formats) expect(EXPORT_FORMATS).toContain(f);
      if (s.scope === 'tenant') expect(Object.values(TenantRole)).toContain(s.minRole);
    }
  });

  it('keeps the premium insight downloads behind the same plan flag as their lenses', () => {
    expect(getExportSource('insights.capitalization')).toMatchObject({ scope: 'tenant', planFeature: 'advancedInsights' });
    expect(getExportSource('insights.evidence-pack')).toMatchObject({ scope: 'tenant', planFeature: 'advancedInsights' });
  });

  it('keeps the operator exports platform-scoped (superadmin gate), never tenant-pullable', () => {
    expect(getExportSource('admin.audit-log')?.scope).toBe('platform');
    expect(getExportSource('admin.permission-matrix')?.scope).toBe('platform');
  });
});
