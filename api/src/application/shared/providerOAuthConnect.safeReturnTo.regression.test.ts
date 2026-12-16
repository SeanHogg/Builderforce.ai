/** `safeReturnTo` now applies the shared same-origin guard, so the bypasses the old prefix check let through fall back. */
import { describe, expect, it } from 'vitest';
import { safeReturnTo } from './providerOAuthConnect';

describe('safeReturnTo', () => {
  it('regression: refuses backslash and control-character targets that navigate off-site', () => {
    for (const bad of ['/\\evil.example', '/\t/evil.example', '/\n/evil.example', '/a\u007fb', '/https://evil.example']) {
      expect(safeReturnTo(bad, '/growth'), JSON.stringify(bad)).toBe('/growth');
    }
  });

  it('regression: still trims surrounding whitespace before checking a safe path', () => {
    expect(safeReturnTo('  /growth/campaigns  ', '/growth')).toBe('/growth/campaigns');
  });

  it('regression: a return path whose query carries an absolute URL is kept', () => {
    expect(safeReturnTo('/board?src=https://x.com/a', '/growth')).toBe('/board?src=https://x.com/a');
    expect(safeReturnTo('/drive#https://b', '/growth')).toBe('/drive#https://b');
  });
});
