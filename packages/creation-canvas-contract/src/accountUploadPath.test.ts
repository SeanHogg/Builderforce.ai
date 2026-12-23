import { describe, expect, it } from 'vitest';
import { ACCOUNT_UPLOAD_PATH_PREFIXES, accountUploadPath } from './accountUploadPath.js';

describe('accountUploadPath', () => {
  it('answers the normalised upload path of a same-origin path or an absolute URL on the base origin', () => {
    expect(accountUploadPath('/api/brain/uploads/t1/poster.png')).toBe('/api/brain/uploads/t1/poster.png');
    expect(accountUploadPath('/api/brain-files/k1?exp=1&sig=s')).toBe('/api/brain-files/k1?exp=1&sig=s');
    expect(accountUploadPath('https://h.test/v1/api/brain/uploads/k', 'https://h.test/v1')).toBe('/api/brain/uploads/k');
    expect(accountUploadPath('/api/brain/uploads/./k')).toBe('/api/brain/uploads/k');
    expect(ACCOUNT_UPLOAD_PATH_PREFIXES).toContain('/api/brain/uploads/');
  });

  it('regression: no spelling climbs out of the upload path — judged after the URL parser resolves it', () => {
    for (const value of [
      '/api/brain/uploads/.\t./.\t./auth/logout', // a parser deletes the tab, then collapses `..`
      '/api/brain/uploads/.\n./.\n./auth/logout',
      '/api/brain/uploads/.\r./x',
      '/api/brain/uploads/%2E%2E/%2E%2E/auth/logout', // uppercase encoded dots
      '/api/brain/uploads/..%2F..%2Fauth/logout', // an encoded slash a server may decode later
      '/api/brain/uploads/..%5c..%5cauth',
      '/api/brain/uploads/..\\..\\auth/logout',
      '//evil.example/api/brain/uploads/x', // a double slash is another host
      '/api/brain/uploads/../../auth/logout',
      '/api/brain/uploads/',
      '/api/creation-sessions',
      ' /api/brain/uploads/x',
    ]) {
      expect(accountUploadPath(value), JSON.stringify(value)).toBeNull();
    }
  });

  it('refuses another origin, and a path outside the base URL\'s own mount', () => {
    expect(accountUploadPath('https://evil.test/api/brain/uploads/k', 'https://h.test')).toBeNull();
    expect(accountUploadPath('https://h.test/api/brain/uploads/k', 'https://h.test/v1')).toBeNull();
    expect(accountUploadPath('https://h.test/api/brain/uploads/k')).toBeNull();
  });
});
