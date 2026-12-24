import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';

const gate = vi.hoisted(() => ({ admit: vi.fn(), caller: vi.fn() }));
vi.mock('../middleware/trainJobTokenAuth', () => ({
  admitTrainJobToken: gate.admit,
  TRAIN_JOB_TOKEN_FORBIDDEN: { error: 'This token is not valid for this endpoint', code: 'run_token_forbidden' },
}));
vi.mock('../middleware/callerTenant', () => ({ resolveCallerTenant: gate.caller }));

const { createTelemetryRoutes } = await import('./telemetryRoutes');

const SPAN = { kind: 'own_model.train', traceId: 'a'.repeat(32), durationMs: 5, attributes: { wallMs: 5 } };
const post = (app: ReturnType<typeof createTelemetryRoutes>) =>
  app.request('/spans', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify([SPAN]) });

beforeEach(() => {
  gate.admit.mockReset();
  gate.caller.mockReset();
});

describe('POST /api/telemetry/spans with a notebook job token', () => {
  it('stores the job own_model spans under the token tenant, without a session', async () => {
    gate.admit.mockResolvedValue({ kind: 'admitted', claims: { typ: 'own-model-train-job', xt: 9, rid: 'job-1', iat: 0, exp: 0 }, db: {}, segmentId: 's' });
    const db = fakeDb([[]]);
    const res = await post(createTelemetryRoutes(db as never));
    expect(res.status).toBe(201);
    expect(gate.caller).not.toHaveBeenCalled();
    expect((db.calls[0]!.payload as Array<{ tenantId: number }>)[0]!.tenantId).toBe(9);
  });

  it('refuses a job token whose spans are not its job (403), never trying another credential', async () => {
    gate.admit.mockResolvedValue({ kind: 'forbidden' });
    const res = await post(createTelemetryRoutes(fakeDb([]) as never));
    expect(res.status).toBe(403);
    expect(gate.caller).not.toHaveBeenCalled();
  });

  it('regression: without a job token the agent-host key / tenant JWT path is unchanged', async () => {
    gate.admit.mockResolvedValue({ kind: 'no_token' });
    gate.caller.mockResolvedValue(null);
    expect((await post(createTelemetryRoutes(fakeDb([]) as never))).status).toBe(401);
    expect(gate.caller).toHaveBeenCalledTimes(1);
  });
});
