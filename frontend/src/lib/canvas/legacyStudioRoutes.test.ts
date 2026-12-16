import { describe, expect, it } from 'vitest';
import { legacyStudioTarget } from './legacyStudioRoutes';

const BOARD = '3edb71de-fa23-41f5-9871-54839a9e1192';

/** Same-origin and under the canvas: what every redirect target must be. */
function expectCanvasPath(target: string | null) {
  expect(target).not.toBeNull();
  const url = new URL(target!, 'https://builderforce.ai');
  expect(url.origin).toBe('https://builderforce.ai');
  expect(url.pathname === '/create' || url.pathname.startsWith('/create/')).toBe(true);
  expect(target!.startsWith('//')).toBe(false);
  expect(target!.includes('\\')).toBe(false);
}

describe('legacyStudioTarget — /studio exists only as a redirect', () => {
  it('regression: sends the Studio home, its project page, its device shell and its bookmarks to the canvas', () => {
    expect(legacyStudioTarget('/studio')).toBe('/create');
    expect(legacyStudioTarget('/studio/')).toBe('/create');
    expect(legacyStudioTarget('/studio/project/42')).toBe('/create/build/42');
    expect(legacyStudioTarget('/studio/local')).toBe('/create/local');
    expect(legacyStudioTarget(`/studio/${BOARD}`)).toBe(`/create/${BOARD}`);
  });

  it('regression: a legacy local-<id> bookmark keeps its id — the canvas page re-keys it and imports the legacy board', () => {
    expect(legacyStudioTarget(`/studio/local-${BOARD}`)).toBe(`/create/local-${BOARD}`);
    expect(legacyStudioTarget('/studio/local-not-a-uuid')).toBe('/create/local-not-a-uuid');
  });

  it('lands a malformed Studio path on the library rather than a 404', () => {
    expect(legacyStudioTarget('/studio/project')).toBe('/create');
    expect(legacyStudioTarget('/studio/project/42/extra')).toBe('/create');
    expect(legacyStudioTarget(`/studio/${BOARD}/extra`)).toBe('/create');
  });

  it('regression: a malformed escape never throws (the middleware would 500) — it lands on the library', () => {
    expect(() => legacyStudioTarget('/studio/project/%E0%A4%A')).not.toThrow();
    expect(legacyStudioTarget('/studio/project/%E0%A4%A')).toBe('/create');
    expect(legacyStudioTarget('/studio/%E0%A4%A')).toBe('/create');
  });

  it('decodes a project ref once and re-encodes it, so a %20 ref is not double-encoded', () => {
    expect(legacyStudioTarget('/studio/project/my%20app')).toBe('/create/build/my%20app');
  });

  it('regression: never produces an off-site or protocol-relative target', () => {
    for (const path of [
      '/studio//evil.com',
      '/studio/%2F%2Fevil.com',
      '/studio/project/%2F%2Fevil.com',
      '/studio/project//evil.com',
      '/studio/\\evil.com',
      '/studio/%5C%5Cevil.com',
      '/studio/project/%5C%5Cevil.com',
      '/studio/https:%2F%2Fevil.com',
    ]) {
      expectCanvasPath(legacyStudioTarget(path));
    }
    expect(legacyStudioTarget('/studio/%2F%2Fevil.com')).toBe('/create/%2F%2Fevil.com');
    expect(legacyStudioTarget('/studio/project/%2F%2Fevil.com')).toBe('/create/build/%2F%2Fevil.com');
  });

  it('regression: a segment that decodes to . or .. lands on the library — /create/.. would resolve to /', () => {
    for (const path of [
      '/studio/%2E%2E',
      '/studio/%2e%2e',
      '/studio/%2E',
      '/studio/.%2E',
      '/studio/project/%2E%2E',
      '/studio/project/%2E',
    ]) {
      expect(legacyStudioTarget(path)).toBe('/create');
      expectCanvasPath(legacyStudioTarget(path));
    }
  });

  it('leaves every other path alone, including look-alikes', () => {
    expect(legacyStudioTarget('/create')).toBeNull();
    expect(legacyStudioTarget('/studios')).toBeNull();
    expect(legacyStudioTarget('/api/studio/models')).toBeNull();
  });
});
