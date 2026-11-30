// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { attachmentSourceOf, hasAttachmentSource, type AttachmentBytesReader } from './attachmentSource';

const MEDIA = 'media:11111111-1111-4111-8111-111111111111';
const LEGACY = 'data:application/pdf;base64,JVBERg==';
const nothingHere: AttachmentBytesReader = async () => undefined;

describe('hasAttachmentSource', () => {
  it('is true for any retained reference, and false for none', () => {
    expect(hasAttachmentSource({ sourceFileKey: '7/private/media/a.pdf' })).toBe(true);
    expect(hasAttachmentSource({ sourceDataUrl: LEGACY })).toBe(true);
    expect(hasAttachmentSource({ sourceMediaUrl: MEDIA })).toBe(true);
    expect(hasAttachmentSource({ sourceMediaUrl: '' })).toBe(false);
    expect(hasAttachmentSource({ title: 'scan.pdf' })).toBe(false);
  });
});

describe('attachmentSourceOf', () => {
  it('prefers the uploaded key, without reading the device', async () => {
    const readBytes = vi.fn(nothingHere);
    expect(await attachmentSourceOf({ sourceFileKey: '7/private/media/a.pdf', sourceDataUrl: LEGACY, sourceMediaUrl: MEDIA }, readBytes))
      .toEqual({ sourceFileKey: '7/private/media/a.pdf' });
    expect(readBytes).not.toHaveBeenCalled();
  });

  it('reads a legacy inline copy next, without reading the device', async () => {
    const readBytes = vi.fn(nothingHere);
    expect(await attachmentSourceOf({ sourceDataUrl: LEGACY, sourceMediaUrl: MEDIA }, readBytes)).toEqual({ dataUrl: LEGACY });
    expect(readBytes).not.toHaveBeenCalled();
  });

  it('sends bytes still on this device as a data URL', async () => {
    const readBytes = vi.fn(async () => new Blob(['%PDF'], { type: 'application/pdf' }));
    const source = await attachmentSourceOf({ sourceMediaUrl: MEDIA }, readBytes);
    expect(readBytes).toHaveBeenCalledWith(MEDIA);
    expect(source).toEqual({ dataUrl: `data:application/pdf;base64,${btoa('%PDF')}` });
  });

  it('is null when the device no longer holds the bytes, or nothing was retained', async () => {
    expect(await attachmentSourceOf({ sourceMediaUrl: MEDIA }, nothingHere)).toBeNull();
    expect(await attachmentSourceOf({ title: 'scan.pdf' }, nothingHere)).toBeNull();
  });
});
