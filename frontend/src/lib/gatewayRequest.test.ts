import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('./builderforceApi', () => ({ request: api.request }));

import { ApiRequestError } from './apiClient';
import { gatewayRequest } from './gatewayRequest';

beforeEach(() => { api.request.mockReset(); });

describe('gatewayRequest', () => {
  it('regression: a refusal keeps its details, so the connect flow can read which role it needs', async () => {
    api.request.mockRejectedValue(new ApiRequestError('Requires Manager role', 403, 'role_required', { requiredRole: 'manager' }));
    await expect(gatewayRequest('/llm/provider-keys/kimi/oauth/start', { method: 'POST' })).resolves.toEqual({
      status: 403,
      body: { code: 'role_required', error: 'Requires Manager role', details: { requiredRole: 'manager' } },
    });
  });

  it('anything that is not an API answer still throws', async () => {
    api.request.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(gatewayRequest('/llm/provider-keys')).rejects.toThrow('Failed to fetch');
  });
});
