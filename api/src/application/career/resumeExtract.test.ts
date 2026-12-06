import { describe, expect, it } from 'vitest';
import { DOCX_MEDIA_TYPE, PDF_MEDIA_TYPE, type ExtractResult } from '@builderforce/document-contract';
import { ServiceUnavailableError } from '../../domain/shared/errors';
import { fakeDocumentsPort } from '../documents/fakeDocumentsPort.test-util';
import { extractResumeText } from './resumeExtract';

/**
 * Parity oracle for `extractResumeText`: the outcomes (and messages) callers see for each file kind. PDF / DOCX text comes
 * from the documents port, scripted here to answer what the service would for that file; the real bytes are the service's
 * own suite's concern.
 */

const ZIP = new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0]);
const PDF = new TextEncoder().encode('%PDF-1.4 stub');
const WORD_ENTRIES = ['[Content_Types].xml', 'word/document.xml'];

const answering = (result: ExtractResult) => fakeDocumentsPort({ extract: async () => result });

describe('extractResumeText', () => {
  it('reads a DOCX: the port text is control-stripped and trimmed', async () => {
    const documents = answering({ status: 'text', text: ' Jane & Co\nSkills\tTypeScript\u0007 ', zipEntries: WORD_ENTRIES });
    expect(await extractResumeText(ZIP, { filename: 'cv.docx' }, documents)).toEqual({ ok: true, text: 'Jane & Co\nSkills\tTypeScript' });
  });

  it('detects a DOCX by its zip magic even when mislabeled', async () => {
    const documents = answering({ status: 'text', text: 'Hello', zipEntries: WORD_ENTRIES });
    const result = await extractResumeText(ZIP, { contentType: 'application/octet-stream' }, documents);
    expect(result).toEqual({ ok: true, text: 'Hello' });
  });

  it('a DOCX with no text is NO_TEXT_LAYER', async () => {
    const documents = answering({ status: 'no-text', zipEntries: WORD_ENTRIES });
    expect(await extractResumeText(ZIP, { filename: 'cv.docx' }, documents)).toEqual({
      ok: false,
      code: 'NO_TEXT_LAYER',
      message: 'This .docx contained no text.',
    });
  });

  it('a zip that is not a Word document is UNSUPPORTED_MEDIA_TYPE', async () => {
    const documents = answering({ status: 'no-text', zipEntries: ['xl/workbook.xml'] });
    expect(await extractResumeText(ZIP, { filename: 'book.xlsx' }, documents)).toEqual({
      ok: false,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'This zip is not a Word .docx.',
    });
  });

  it('bytes that start PK but do not unzip are UNSUPPORTED_MEDIA_TYPE "not a readable .docx"', async () => {
    const documents = answering({ status: 'unreadable', reason: 'not a zip' });
    expect(await extractResumeText(new Uint8Array([0x50, 0x4b, 1, 2, 3, 4, 5, 6]), { filename: 'cv.docx' }, documents)).toEqual({
      ok: false,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'This file is not a readable .docx.',
    });
  });

  it('a zip that lists its entries but whose deflate data is corrupt is "not a readable .docx", never "no text"', async () => {
    const documents = answering({ status: 'unreadable', reason: 'corrupt', zipEntries: WORD_ENTRIES });
    expect(await extractResumeText(ZIP, { filename: 'cv.docx' }, documents)).toEqual({
      ok: false,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'This file is not a readable .docx.',
    });
  });

  it('a malformed PDF is NO_TEXT_LAYER with the "Could not read this PDF" message', async () => {
    const documents = answering({ status: 'unreadable', reason: 'Invalid PDF structure' });
    const result = await extractResumeText(PDF, { filename: 'bad.pdf' }, documents);
    expect(result).toEqual({ ok: false, code: 'NO_TEXT_LAYER', message: 'Could not read this PDF: Invalid PDF structure.' });
  });

  it('reads a PDF with a text layer', async () => {
    const documents = answering({ status: 'text', text: 'Hello Resume\n' });
    expect(await extractResumeText(PDF, { contentType: 'application/pdf' }, documents)).toEqual({ ok: true, text: 'Hello Resume' });
  });

  it('detects a PDF by magic bytes when unlabeled', async () => {
    const documents = answering({ status: 'text', text: 'Hello Resume' });
    expect(await extractResumeText(PDF, {}, documents)).toEqual({ ok: true, text: 'Hello Resume' });
  });

  it('a PDF with no text layer is NO_TEXT_LAYER with the scan message', async () => {
    const documents = answering({ status: 'no-text' });
    expect(await extractResumeText(PDF, { filename: 'scan.pdf' }, documents)).toEqual({
      ok: false,
      code: 'NO_TEXT_LAYER',
      message: 'This PDF has no text layer — it looks like a scan or a photo.',
    });
  });

  it('legacy .doc is UNSUPPORTED_MEDIA_TYPE', async () => {
    const documents = fakeDocumentsPort();
    expect(await extractResumeText(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), { filename: 'cv.doc' }, documents)).toEqual({
      ok: false,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Legacy .doc files are not supported — save as .docx or PDF.',
    });
    expect(await extractResumeText(new Uint8Array([1, 2, 3]), { contentType: 'application/msword' }, documents)).toMatchObject({
      ok: false,
      code: 'UNSUPPORTED_MEDIA_TYPE',
    });
    expect(documents.extracts).toHaveLength(0);
  });

  it('binary bytes of an unknown type are UNSUPPORTED_MEDIA_TYPE and name the content type', async () => {
    const bytes = new Uint8Array([0, 1, 2, 3, 4, 5]);
    expect(await extractResumeText(bytes, { contentType: 'image/png' }, fakeDocumentsPort())).toEqual({
      ok: false,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Unsupported file type (image/png). Supported: PDF, DOCX, text, Markdown, JSON.',
    });
  });

  it('plain text and Markdown are decoded as-is, trimmed and control-stripped, without the service', async () => {
    const documents = fakeDocumentsPort();
    const bytes = new TextEncoder().encode('  # Jane\u0007 Doe\n- TypeScript  ');
    expect(await extractResumeText(bytes, { filename: 'cv.md' }, documents)).toEqual({ ok: true, text: '# Jane Doe\n- TypeScript' });
    expect(documents.extracts).toHaveLength(0);
  });

  it('an empty text file is NO_TEXT_LAYER', async () => {
    expect(await extractResumeText(new TextEncoder().encode('   \n'), { filename: 'cv.txt' }, fakeDocumentsPort())).toEqual({
      ok: false,
      code: 'NO_TEXT_LAYER',
      message: 'This file decoded to empty text.',
    });
  });

  it('regression: PDF and DOCX text are read through the documents port', async () => {
    const pdfPort = answering({ status: 'text', text: 'pdf text' });
    await extractResumeText(PDF, { filename: 'cv.pdf' }, pdfPort);
    expect(pdfPort.extracts).toHaveLength(1);
    expect(pdfPort.extracts[0]!.request).toEqual({ mediaType: PDF_MEDIA_TYPE });
    expect(pdfPort.extracts[0]!.bytes).toBe(PDF);

    const docxPort = answering({ status: 'text', text: 'docx text', zipEntries: WORD_ENTRIES });
    await extractResumeText(ZIP, { filename: 'cv.docx' }, docxPort);
    expect(docxPort.extracts).toHaveLength(1);
    expect(docxPort.extracts[0]!.request).toEqual({ mediaType: DOCX_MEDIA_TYPE });
    expect(docxPort.extracts[0]!.bytes).toBe(ZIP);
  });

  it('an ordinary extractor failure is still an unreadable file', async () => {
    const failing = fakeDocumentsPort({ extract: async () => { throw new Error('boom'); } });
    expect(await extractResumeText(PDF, { filename: 'cv.pdf' }, failing)).toEqual({
      ok: false,
      code: 'NO_TEXT_LAYER',
      message: 'Could not read this PDF: boom.',
    });
    expect(await extractResumeText(ZIP, { filename: 'cv.docx' }, failing)).toMatchObject({
      ok: false,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'This file is not a readable .docx.',
    });
  });

  it('regression: a service outage is not reported as an unreadable file', async () => {
    const down = fakeDocumentsPort({ extract: async () => { throw new ServiceUnavailableError('documents down'); } });
    await expect(extractResumeText(PDF, { filename: 'cv.pdf' }, down)).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(extractResumeText(ZIP, { filename: 'cv.docx' }, down)).rejects.toBeInstanceOf(ServiceUnavailableError);
  });
});
