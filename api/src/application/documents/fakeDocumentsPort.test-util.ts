/**
 * A fake {@link DocumentsPort} for the api's tests: it records what each caller asked for and answers with canned bytes, so
 * a test asserts the REQUEST a caller built (the api's job) rather than the document the documents service writes (its own
 * suite's). Pass `overrides` to script a result or a failure.
 */

import { canWatermark, type ExtractRequest, type ExtractResult, type RenderRequest, type WatermarkRequest, type WatermarkResult } from '@builderforce/document-contract';
import type { DocumentsPort } from './DocumentsPort';

export interface FakeDocumentsPort extends DocumentsPort {
  readonly renders: Array<{ request: RenderRequest; source?: Uint8Array }>;
  readonly watermarks: Array<{ bytes: Uint8Array; request: WatermarkRequest }>;
  readonly extracts: Array<{ bytes: Uint8Array; request: ExtractRequest }>;
}

export function fakeDocumentsPort(overrides: Partial<DocumentsPort> = {}): FakeDocumentsPort {
  const renders: FakeDocumentsPort['renders'] = [];
  const watermarks: FakeDocumentsPort['watermarks'] = [];
  const extracts: FakeDocumentsPort['extracts'] = [];
  return {
    renders,
    watermarks,
    extracts,
    async render(request: RenderRequest, source?: Uint8Array): Promise<Uint8Array> {
      renders.push({ request, ...(source ? { source } : {}) });
      return overrides.render ? overrides.render(request, source) : new TextEncoder().encode(`fake-${request.format}`);
    },
    async watermark(bytes: Uint8Array, request: WatermarkRequest): Promise<WatermarkResult> {
      watermarks.push({ bytes, request });
      if (overrides.watermark) return overrides.watermark(bytes, request);
      return canWatermark(request.mime)
        ? { bytes: new TextEncoder().encode(`stamped:${request.label}`), outcome: 'stamped' }
        : { bytes, outcome: 'not-applicable' };
    },
    async extract(bytes: Uint8Array, request: ExtractRequest): Promise<ExtractResult> {
      extracts.push({ bytes, request });
      return overrides.extract ? overrides.extract(bytes, request) : { status: 'unreadable', reason: 'fake' };
    },
  };
}
