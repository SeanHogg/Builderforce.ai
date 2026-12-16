/** THE same-origin redirect guard: what it lets through, what it refuses, and the fallback. */
import { describe, expect, it } from 'vitest';
import { isSafeRelativePath, safeRedirectPath } from './index';

describe('isSafeRelativePath', () => {
  it('accepts a relative path on this origin, query and hash included', () => {
    for (const path of ['/', '/dashboard', '/create/abc', '/dashboard?tab=1', '/a#b', '/a/b?next=/c']) {
      expect(isSafeRelativePath(path), path).toBe(true);
    }
  });

  it('refuses absolute, protocol-relative, scheme and backslash targets', () => {
    for (const path of [
      'https://evil.com', '//evil.com', 'javascript:alert(1)', 'data:text/html,x', '/https://evil.com',
      '/\\evil.com', '\\\\evil.com', 'dashboard', '',
    ]) {
      expect(isSafeRelativePath(path), path).toBe(false);
    }
  });

  it('refuses null, undefined and non-strings', () => {
    expect(isSafeRelativePath(null)).toBe(false);
    expect(isSafeRelativePath(undefined)).toBe(false);
    expect(isSafeRelativePath(42 as unknown as string)).toBe(false);
  });

  it('regression: refuses a raw control character, which the URL parser deletes into //evil.com', () => {
    for (const path of ['/\t/evil.com', '/\n/evil.com', '/\r/evil.com', '/a\u0000b', '/a\u007fb']) {
      expect(isSafeRelativePath(path), JSON.stringify(path)).toBe(false);
    }
  });

  it('regression: a query that carries an absolute URL stays a safe same-origin path', () => {
    for (const path of ['/board?src=https://x.com/a', '/a#https://b', '/a?x=1#y=http://c']) {
      expect(isSafeRelativePath(path), path).toBe(true);
    }
    for (const path of ['/https://evil.com', '/x://y', '//evil.com', '/\\evil.com', '/\t/evil.com', '/a?b=\\c']) {
      expect(isSafeRelativePath(path), JSON.stringify(path)).toBe(false);
    }
  });
});

describe('safeRedirectPath', () => {
  it('returns a safe path unchanged', () => {
    expect(safeRedirectPath('/create/abc')).toBe('/create/abc');
  });

  it('falls back to /dashboard by default, or to the given fallback', () => {
    expect(safeRedirectPath('//evil.com')).toBe('/dashboard');
    expect(safeRedirectPath(null)).toBe('/dashboard');
    expect(safeRedirectPath('https://evil.com', '/login')).toBe('/login');
  });

  it('regression: a control-character target falls back', () => {
    expect(safeRedirectPath('/\t/evil.com')).toBe('/dashboard');
  });
});
