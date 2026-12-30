/**
 * HOST-G015 (round 4, H2): `POST /tasks/:taskId/broadcast` sends a run ONLY to on-prem hosts,
 * which enforce no write scope, so a write-scoped ticket is refused before any run is submitted —
 * by the same predicate the dispatcher routes by. Round 5 (L8): the route asks ONE application
 * call, `broadcastTaskFor`, which loads the tenant's ticket and decides.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('./cloudAgent/agent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudAgent/agent')>()),
  agentAllowsHostExecution: () => true,
  resolveCloudAgent: vi.fn(),
}));

import { broadcastTaskFor } from './taskBroadcast';

/** A db whose one `select … innerJoin … where` returns `rows`. */
const dbWith = (rows: unknown[]) => ({
  select: () => ({ from: () => ({ innerJoin: () => ({ where: async () => rows }) }) }),
}) as never;

const ticket = (writePaths: unknown) => ({ id: 41, title: 't', description: null, priority: 'medium', projectId: 7, assignedAgentHostId: null, writePaths });

describe('broadcastTaskFor', () => {
  it('regression: a ticket with tasks.write_paths is refused (409) with the write_scoped code', async () => {
    await expect(broadcastTaskFor(dbWith([ticket(['.builderforce/conversion/proposed/'])]), 3, 41, undefined))
      .resolves.toMatchObject({ ok: false, status: 409, refusal: { code: 'write_scoped', error: expect.any(String) } });
  });

  it('regression: a payload allowlist alone is refused too', async () => {
    await expect(broadcastTaskFor(dbWith([ticket(null)]), 3, 41, JSON.stringify({ writePaths: ['docs/'] })))
      .resolves.toMatchObject({ ok: false, status: 409, refusal: { code: 'write_scoped' } });
  });

  it('an ordinary ticket may be broadcast, and is handed back for the approval gate', async () => {
    await expect(broadcastTaskFor(dbWith([ticket(null)]), 3, 41, undefined)).resolves.toEqual({ ok: true, task: ticket(null) });
  });

  it('another tenant’s (or a missing) ticket is a 404', async () => {
    await expect(broadcastTaskFor(dbWith([]), 3, 41, undefined)).resolves.toEqual({ ok: false, status: 404, error: 'Task not found' });
  });
});
