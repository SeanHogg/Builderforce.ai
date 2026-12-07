import { afterEach, describe, expect, it, vi } from 'vitest';

import * as route from './route';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /health', () => {
  it('regression: is force-dynamic — without the old Edge Runtime a request-free GET is prerendered, freezing commit at null', () => {
    expect(route.dynamic).toBe('force-dynamic');
  });

  it('reports the GIT_SHA the deploy stamped, read at request time', async () => {
    vi.stubEnv('GIT_SHA', ' abc123 ');
    const body = await route.GET().json();
    expect(body).toMatchObject({ status: 'ok', worker: 'builderforce-frontend', commit: 'abc123' });
  });

  it('reports null when unstamped', async () => {
    vi.stubEnv('GIT_SHA', '');
    expect((await route.GET().json()).commit).toBeNull();
  });
});
