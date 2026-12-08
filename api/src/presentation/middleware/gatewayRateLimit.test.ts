import { describe, expect, it, vi } from 'vitest';

const limiter = vi.hoisted(() => vi.fn(async (_c: unknown, next: () => Promise<void>) => next()));
vi.mock('./rateLimitMiddleware', () => ({ rateLimitMiddleware: limiter }));

import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { mountGatewayRateLimit } from './gatewayRateLimit';

describe('mountGatewayRateLimit', () => {
  const app = new Hono<HonoEnv>();
  mountGatewayRateLimit(app);
  app.get('/llm/v1/models', (c) => c.text('ok'));
  app.get('/v1/semantic-cache', (c) => c.text('ok'));
  app.get('/api/projects', (c) => c.text('ok'));

  it('throttles both gateway prefixes', async () => {
    limiter.mockClear();
    await app.request('/llm/v1/models');
    await app.request('/v1/semantic-cache');
    expect(limiter).toHaveBeenCalledTimes(2);
  });

  it('leaves every other prefix to its own mount', async () => {
    limiter.mockClear();
    await app.request('/api/projects');
    expect(limiter).not.toHaveBeenCalled();
  });
});
