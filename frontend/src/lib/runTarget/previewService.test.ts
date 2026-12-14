import { describe, expect, it } from 'vitest';
import { applicationPreviewOf, defaultPreviewTabOf, previewServiceOf } from './previewService';
import type { RunService } from './runTarget';

const svc = (over: Partial<RunService> & { id: string }): RunService => ({ state: 'live', previewable: true, ...over });
const api = svc({ id: 'api', role: 'backend', url: 'https://k-preview.example/__bfwc/r/__port/8000/' });
const web = svc({ id: 'web', role: 'frontend', url: 'https://k-preview.example/__bfwc/r/__port/5173/' });

describe('previewServiceOf', () => {
  it('prefers the service marked preview', () => {
    const marked = svc({ id: 'admin', role: 'backend', preview: true, url: 'https://admin/' });
    expect(previewServiceOf([web, marked])?.id).toBe('admin');
  });

  it('regression: prefers a frontend over an earlier API', () => {
    expect(previewServiceOf([api, web])?.id).toBe('web');
  });

  it('regression: waits (undefined) while the intended site has no url, even when the API has one', () => {
    const compiling = svc({ id: 'web', role: 'frontend', state: 'starting' });
    expect(previewServiceOf([api, compiling])).toBeUndefined();
  });

  it('falls back to the first previewable service with a url when no site is intended', () => {
    const worker = svc({ id: 'worker', role: 'backend' });
    expect(previewServiceOf([worker, api])?.id).toBe('api');
    expect(previewServiceOf([worker])).toBeUndefined();
  });

  it('ignores services that are not previewable', () => {
    const db = svc({ id: 'db', previewable: false, url: 'https://db/' });
    expect(previewServiceOf([db])).toBeUndefined();
  });

  it('regression: the Studio frames the frontend, not the Express API on port 8000 that is first in manifest order', () => {
    const chosen = previewServiceOf([api, web]);
    expect(chosen?.url).toBe(web.url);
    expect(chosen?.url).not.toContain('/__port/8000/');
  });
});

describe('defaultPreviewTabOf', () => {
  it('regression: opens on the intended site while it starts, not on the API', () => {
    const compiling = svc({ id: 'web', role: 'frontend', state: 'starting' });
    expect(defaultPreviewTabOf([api, compiling])?.id).toBe('web');
  });

  it('regression: opens on the first tab when no site is intended and nothing serves', () => {
    expect(defaultPreviewTabOf([svc({ id: 'a' }), svc({ id: 'b' })])?.id).toBe('a');
    expect(defaultPreviewTabOf([])).toBeUndefined();
  });
});

describe('previewServiceOf over the services that can serve', () => {
  it('regression: a frontend that is not exposed (never previewable) does not block the API: the API is framed', () => {
    const unexposed = svc({ id: 'web', role: 'frontend', previewable: false });
    expect(previewServiceOf([api, unexposed])?.id).toBe('api');
    expect(defaultPreviewTabOf([api, unexposed])?.id).toBe('api');
  });

  it('regression: a starting exposed frontend does block: wait (undefined) and its tab is the default', () => {
    const starting = svc({ id: 'web', role: 'frontend', state: 'starting' });
    expect(previewServiceOf([api, starting])).toBeUndefined();
    expect(defaultPreviewTabOf([api, starting])?.id).toBe('web');
  });

  it('regression: a container session (no role) opens on the first tab with a URL', () => {
    const noUrl = svc({ id: 'app-a' });
    const withUrl = svc({ id: 'app-b', url: 'https://preview.test/b' });
    expect(previewServiceOf([noUrl, withUrl])?.id).toBe('app-b');
    expect(defaultPreviewTabOf([noUrl, withUrl])?.id).toBe('app-b');
  });
});

describe('application preview status', () => {
  it('waits for the frontend when the backend is already live', () => {
    const frontend = svc({ id: 'web', role: 'frontend', state: 'starting' });
    expect(applicationPreviewOf([api, frontend])).toEqual({ phase: 'starting' });
    expect(applicationPreviewOf([api, { ...frontend, url: web.url }])).toEqual({ phase: 'starting' });
    expect(applicationPreviewOf([api, { ...frontend, state: 'failed' }])).toEqual({ phase: 'failed' });
    expect(applicationPreviewOf([api, web])).toEqual({ phase: 'live', url: web.url });
  });

  it('reports a run without an exposed service as having no web preview', () => {
    expect(applicationPreviewOf([])).toEqual({ phase: 'noWebPreview' });
  });

  it('reports failure for a failed run without an exposed service', () => {
    expect(applicationPreviewOf([svc({ id: 'worker', previewable: false, state: 'failed' })])).toEqual({ phase: 'failed' });
  });

  it('ignores an old URL for a stopped service when another service can be framed', () => {
    const stopped = svc({ id: 'old', state: 'stopped', url: 'https://preview.test/old' });
    expect(applicationPreviewOf([stopped, api])).toEqual({ phase: 'live', url: api.url });
  });
});
