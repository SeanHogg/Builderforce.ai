import { describe, expect, it } from 'vitest';
import { roomFurnitureModel, roomSafeUrl } from './roomDesign.js';

describe('roomSafeUrl', () => {
  it('keeps an https URL and a same-origin account upload', () => {
    expect(roomSafeUrl('https://cdn.example/poster.png')).toBe('https://cdn.example/poster.png');
    expect(roomSafeUrl('/api/brain/uploads/t1/u1/poster.png')).toBe('/api/brain/uploads/t1/u1/poster.png');
  });

  it('regression: a same-origin path outside the upload prefix is refused, so a room cannot make a buyer call the API', () => {
    for (const url of ['/api/creation-sessions', '/api/auth/logout', '/settings', '/api/brain/uploads/../../auth/logout', '/api/brain/uploads/%2e%2e/x', '/api\\brain\\uploads\\x']) {
      expect(roomSafeUrl(url), url).toBeUndefined();
    }
    expect(roomFurnitureModel({ url: '/api/admin/export', format: 'glb' })).toBeUndefined();
  });

  it('regression: a tab, newline, double slash, encoded slash or uppercase %2E cannot reach /api/... ', () => {
    for (const url of [
      '/api/brain/uploads/.\t./.\t./auth/logout',
      '/api/brain/uploads/.\n./.\n./auth/logout',
      '//api/brain/uploads/x',
      '/api/brain/uploads/..%2F..%2Fauth/logout',
      '/api/brain/uploads/%2E%2E/%2E%2E/auth/logout',
      'https://cdn.example/a\tb.png',
    ]) {
      expect(roomSafeUrl(url), JSON.stringify(url)).toBeUndefined();
    }
  });

  it('stores the normalised path, not the raw text', () => {
    expect(roomSafeUrl('/api/brain/uploads/./t1/poster.png')).toBe('/api/brain/uploads/t1/poster.png');
  });

  it('still refuses scripts, data, protocol-relative and plain http', () => {
    for (const url of ['javascript:alert(1)', 'data:image/png;base64,AA', '//evil.example/x.png', 'http://plain.example/x.png', '']) {
      expect(roomSafeUrl(url), url).toBeUndefined();
    }
  });
});
