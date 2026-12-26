/** Connecting an account requires the Manager role: every step of a connect reports that refusal as `manager_required`. */
import { describe, expect, it, vi } from 'vitest';
import { roleRefusalFields } from '@builderforce/tenant-role';
import { awaitDeviceApproval, completePasteConnect, startProviderConnect, type GatewayRequest } from './index.js';

const answering = (status: number, body: unknown) => vi.fn<GatewayRequest>(async () => ({ status, body }));
const refused = (role: 'manager' | 'owner') => answering(403, { error: 'refused', ...roleRefusalFields(role) });

const steps: ReadonlyArray<[name: string, otherwise: string, run: (request: GatewayRequest) => Promise<unknown>]> = [
  ['start', 'unavailable', (request) => startProviderConnect(request, 'kimi')],
  ['device approval', 'failed', (request) => awaitDeviceApproval(request, 'kimi', { state: 's', intervalMs: 1000 }, { sleep: async () => {}, now: () => 0 })],
  ['paste', 'failed', (request) => completePasteConnect(request, 'kimi', 'code', 's')],
];

describe.each(steps)('%s', (_name, otherwise, run) => {
  it('regression: a Manager refusal is manager_required, and is not asked again', async () => {
    const request = refused('manager');
    await expect(run(request)).rejects.toMatchObject({ reason: 'manager_required', detail: 'refused' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('any other 403 keeps its own reason', async () => {
    await expect(run(refused('owner'))).rejects.toMatchObject({ reason: otherwise });
    await expect(run(answering(403, { error: 'not entitled', code: 'oauth_subscription_not_entitled' }))).rejects.toMatchObject({ reason: otherwise });
  });
});
