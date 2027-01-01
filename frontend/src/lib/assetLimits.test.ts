import { describe, expect, it } from 'vitest';
import {
  ASSET_MAX_BYTES, ASSET_MAX_VIDEO_BYTES, UPLOAD_VIDEO_TYPES, assetMaxBytes, bareMimeType, isUploadVideo, stripMimeParameters,
} from '@builderforce/asset-limits';
import { admitBlob } from '@/domains/canvas/infrastructure/localFirst/blobStore';

describe('MIME type helpers', () => {
  it('drops the parameters and keeps the letter case', () => {
    expect(stripMimeParameters(' Video/WebM ;codecs=vp9')).toBe('Video/WebM');
    expect(stripMimeParameters('')).toBe('');
  });

  it('regression: a bare type is lower case and without parameters', () => {
    expect(bareMimeType('Video/WebM;codecs=vp9')).toBe('video/webm');
  });

  it('knows which types are kept as video', () => {
    for (const type of UPLOAD_VIDEO_TYPES) expect(isUploadVideo(`${type};codecs=x`)).toBe(true);
    expect(isUploadVideo('video/x-matroska')).toBe(false);
  });

  it('gives only those the video ceiling', () => {
    expect(assetMaxBytes('video/quicktime')).toBe(ASSET_MAX_VIDEO_BYTES);
    expect(assetMaxBytes('video/x-matroska')).toBe(ASSET_MAX_BYTES);
    expect(assetMaxBytes('image/png')).toBe(ASSET_MAX_BYTES);
  });

  it('regression: a large video the server does not list is refused when it is added, not at upload', () => {
    const bytes = ASSET_MAX_BYTES + 1;
    expect(admitBlob({ bytes, mimeType: 'video/x-msvideo' }, 0)).toBe('file-too-large');
    expect(admitBlob({ bytes, mimeType: 'video/quicktime' }, 0)).toBeUndefined();
  });
});
