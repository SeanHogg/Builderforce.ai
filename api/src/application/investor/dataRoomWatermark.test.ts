import { describe, expect, it } from 'vitest';
import { fakeDocumentsPort } from '../documents/fakeDocumentsPort.test-util';
import { WatermarkError } from '@builderforce/document-contract';
import { stampDataRoomDocument } from './dataRoomWatermark';

const share = { watermarkLabel: 'Ada <ada@fund.test>', recipientEmail: 'ada@fund.test', roomName: 'Series A room' };
const bytes = new Uint8Array([1, 2, 3]);

describe('stampDataRoomDocument', () => {
  it('regression: a watermarked room stamps through the documents port with the recipient label and room context', async () => {
    const documents = fakeDocumentsPort();
    const out = await stampDataRoomDocument(documents, bytes, 'application/pdf', share);
    expect(documents.watermarks).toHaveLength(1);
    expect(documents.watermarks[0]!.request).toEqual({ mime: 'application/pdf', label: 'Ada <ada@fund.test>', context: 'Series A room' });
    expect(out.stamped).toBe(true);
    expect(new TextDecoder().decode(out.bytes)).toBe('stamped:Ada <ada@fund.test>');
  });

  it('falls back to the recipient email, then "recipient", for the label', async () => {
    const documents = fakeDocumentsPort();
    await stampDataRoomDocument(documents, bytes, 'text/plain', { ...share, watermarkLabel: null });
    await stampDataRoomDocument(documents, bytes, 'text/plain', { ...share, watermarkLabel: null, recipientEmail: null });
    expect(documents.watermarks.map((w) => w.request.label)).toEqual(['ada@fund.test', 'recipient']);
  });

  it('regression: a document the port cannot watermark is not opened', async () => {
    const documents = fakeDocumentsPort({
      watermark: async () => { throw new WatermarkError('This PDF is encrypted.', 422); },
    });
    await expect(stampDataRoomDocument(documents, bytes, 'application/pdf', share)).rejects.toBeInstanceOf(WatermarkError);
  });

  it('regression: a not-applicable outcome is served unstamped', async () => {
    const documents = fakeDocumentsPort();
    const out = await stampDataRoomDocument(documents, bytes, 'image/png', share);
    expect(out.stamped).toBe(false);
    expect(out.bytes).toBe(bytes);
  });
});
