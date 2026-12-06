import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_ERROR_CODES, DOCUMENT_ERROR_STATUS, DOCUMENT_OUTCOME_HEADER, DOCUMENT_REQUEST_HEADER, DocumentError, DocxSourceUnusableError,
  ExtractRequestSchema, RenderRequestSchema, WatermarkError, WatermarkRequestSchema, decodeDocumentRequest, type DocumentErrorCode,
  type RenderRequest,
} from '@builderforce/document-contract';
import { ServiceUnavailableError } from '../../domain/shared/errors';
import { errorResponseBody } from '../../presentation/middleware/errorResponse';
import { createServiceBindingDocumentsClient } from './serviceBindingDocumentsClient';

interface Call { url: string; init: RequestInit & { headers: Record<string, string>; body: Uint8Array } }

/** A fake `env.DOCUMENTS`: records each call and answers with `respond`. */
function fakeBinding(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const binding = {
    async fetch(url: string, init: Call['init']): Promise<Response> {
      const call = { url, init };
      calls.push(call);
      return respond(call);
    },
  } as unknown as Pick<Fetcher, 'fetch'>;
  return { binding, calls };
}

const errorResponse = (code: DocumentErrorCode, message = `${code} message`): Response =>
  Response.json({ code, message }, { status: DOCUMENT_ERROR_STATUS[code] });

const rejection = async (promise: Promise<unknown>): Promise<unknown> => promise.then(() => undefined, (error: unknown) => error);

const DOCX: RenderRequest = { format: 'docx', content: { markdown: '# Hi' } };

describe('serviceBindingDocumentsClient — requests', () => {
  it('sends /render as the contract transport (envelope in the header, content in the framed body) and returns the bytes', async () => {
    const { binding, calls } = fakeBinding(() => new Response(new Uint8Array([7, 8, 9])));
    const bytes = await createServiceBindingDocumentsClient(binding).render({ ...DOCX, useSource: true }, new Uint8Array([1, 2]));
    expect(bytes).toEqual(new Uint8Array([7, 8, 9]));
    const [call] = calls;
    expect(call?.url).toMatch(/\/render$/);
    expect(call?.init.method).toBe('POST');
    const decoded = decodeDocumentRequest(RenderRequestSchema, call?.init.headers[DOCUMENT_REQUEST_HEADER], call!.init.body);
    expect(decoded.request).toEqual({ ...DOCX, useSource: true });
    expect(decoded.bytes).toEqual(new Uint8Array([1, 2]));
  });

  it('sends /watermark with the document as the body and reads the outcome header', async () => {
    const { binding, calls } = fakeBinding(() => new Response(new Uint8Array([5]), { headers: { [DOCUMENT_OUTCOME_HEADER]: 'stamped' } }));
    const result = await createServiceBindingDocumentsClient(binding).watermark(new Uint8Array([1, 2, 3]), { mime: 'application/pdf', label: 'Acme' });
    expect(result).toEqual({ bytes: new Uint8Array([5]), outcome: 'stamped' });
    const decoded = decodeDocumentRequest(WatermarkRequestSchema, calls[0]?.init.headers[DOCUMENT_REQUEST_HEADER], calls[0]!.init.body);
    expect(decoded.request).toEqual({ mime: 'application/pdf', label: 'Acme' });
    expect(decoded.bytes).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('sends /extract and parses the answer', async () => {
    const { binding, calls } = fakeBinding(() => Response.json({ status: 'text', text: 'hello', zipEntries: ['word/document.xml'] }));
    const result = await createServiceBindingDocumentsClient(binding).extract(new Uint8Array([4]), { mediaType: 'application/pdf' });
    expect(result).toEqual({ status: 'text', text: 'hello', zipEntries: ['word/document.xml'] });
    expect(decodeDocumentRequest(ExtractRequestSchema, calls[0]?.init.headers[DOCUMENT_REQUEST_HEADER], calls[0]!.init.body).request).toEqual({ mediaType: 'application/pdf' });
  });
});

describe('serviceBindingDocumentsClient — one test per error code, rethrown as the same domain class', () => {
  it('covers every code the contract declares', () => {
    expect(DOCUMENT_ERROR_CODES.length).toBeGreaterThan(0);
  });

  it.each(DOCUMENT_ERROR_CODES)('%s', async (code) => {
    const { binding } = fakeBinding(() => errorResponse(code));
    const client = createServiceBindingDocumentsClient(binding);
    const error = await rejection(client.render(DOCX));

    if (code === 'DOCX_SOURCE_UNUSABLE') {
      expect(error).toBeInstanceOf(DocxSourceUnusableError);
      expect((error as Error).message).toBe(`${code} message`);
    } else if (code.startsWith('WATERMARK_')) {
      expect(error).toBeInstanceOf(WatermarkError);
      expect((error as WatermarkError).status).toBe(DOCUMENT_ERROR_STATUS[code]);
      expect((error as Error).message).toBe(`${code} message`);
    } else {
      expect(error).toBeInstanceOf(DocumentError);
      // regression: the api's responder answers a contract error with its own status and code, no api-side wrapper class.
      if (DOCUMENT_ERROR_STATUS[code] < 500) expect(errorResponseBody(error)).toMatchObject({ status: DOCUMENT_ERROR_STATUS[code], body: { code } });
      expect(error).toMatchObject({ code, status: DOCUMENT_ERROR_STATUS[code], message: `${code} message` });
    }
  });

  it('rethrows WatermarkError from /watermark with the status the service answered', async () => {
    const { binding } = fakeBinding(() => errorResponse('WATERMARK_UNREADABLE', 'cannot be watermarked'));
    const error = await rejection(createServiceBindingDocumentsClient(binding).watermark(new Uint8Array([1]), { mime: 'application/pdf', label: 'Acme' }));
    expect(error).toBeInstanceOf(WatermarkError);
    expect(error).toMatchObject({ status: 422, message: 'cannot be watermarked' });
  });

  it('rethrows DocxSourceUnusableError so a route can regenerate the document', async () => {
    const { binding } = fakeBinding(() => errorResponse('DOCX_SOURCE_UNUSABLE'));
    expect(await rejection(createServiceBindingDocumentsClient(binding).render({ ...DOCX, useSource: true }, new Uint8Array([1])))).toBeInstanceOf(DocxSourceUnusableError);
  });
});

describe('serviceBindingDocumentsClient — the service cannot be reached', () => {
  it('maps a binding that throws to ServiceUnavailableError', async () => {
    const binding = { fetch: async () => { throw new Error('network down'); } } as unknown as Pick<Fetcher, 'fetch'>;
    const error = await rejection(createServiceBindingDocumentsClient(binding).render(DOCX));
    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect(error).toMatchObject({ code: 'documents_unavailable' });
  });

  it('maps a non-contract error body (a platform 5xx page) to ServiceUnavailableError', async () => {
    const { binding } = fakeBinding(() => new Response('<html>Worker exceeded resource limits</html>', { status: 503 }));
    expect(await rejection(createServiceBindingDocumentsClient(binding).render(DOCX))).toBeInstanceOf(ServiceUnavailableError);
  });

  it('maps a /watermark answer with no valid outcome header, and an unreadable /extract answer, to ServiceUnavailableError', async () => {
    const noOutcome = fakeBinding(() => new Response(new Uint8Array([1])));
    expect(await rejection(createServiceBindingDocumentsClient(noOutcome.binding).watermark(new Uint8Array([1]), { mime: null, label: 'x' }))).toBeInstanceOf(ServiceUnavailableError);
    const badBody = fakeBinding(() => Response.json({ nope: true }));
    expect(await rejection(createServiceBindingDocumentsClient(badBody.binding).extract(new Uint8Array([1]), { mediaType: 'application/pdf' }))).toBeInstanceOf(ServiceUnavailableError);
  });

  it('regression: an unreadable body keeps WHY it was unreadable as the cause instead of discarding it', async () => {
    const notJson = fakeBinding(() => new Response('<html>Worker exceeded resource limits</html>', { status: 503 }));
    const failed = await rejection(createServiceBindingDocumentsClient(notJson.binding).render(DOCX));
    expect(((failed as Error).cause as Error).cause).toBeInstanceOf(SyntaxError);

    const wrongShape = fakeBinding(() => Response.json({ nope: true }));
    const unreadable = await rejection(createServiceBindingDocumentsClient(wrongShape.binding).extract(new Uint8Array([1]), { mediaType: 'application/pdf' }));
    expect(((unreadable as Error).cause as Error).cause).toBeDefined();
  });
});
