import { expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { createFormRoutes } from './formRoutes';

const { publish, deliver } = vi.hoisted(() => ({
  publish: vi.fn(async () => ({ slug: 'survey', invitations: [{ email: 'a@example.org', token: 'test' }] })),
  deliver: vi.fn(async () => ({ sent: 1, failed: 0 })),
}));

vi.mock('../middleware/authMiddleware', async (original) => ({
  ...await original<typeof import('../middleware/authMiddleware')>(),
  authMiddleware: async (c: Context, next: Next) => {
    c.set('tenantId', 7);
    c.set('role', c.req.header('x-test-role'));
    await next();
  },
}));
vi.mock('../../application/collection/formPublishing', () => ({ publishForm: publish }));
vi.mock('../../application/collection/formInvitations', () => ({ deliverFormInvitations: deliver }));

it.each(['developer', 'manager'])('allows %s to publish but gates invitations and reminders', async (role) => {
  vi.clearAllMocks();
  const response = await createFormRoutes({} as never).request('/publish', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': role },
    body: JSON.stringify({ title: 'Survey', audience: 'namedRecipients', remindAfterDays: 2 }),
  }, {} as never);
  expect(response.status).toBe(200);
  expect(publish).toHaveBeenCalledOnce();
  expect(deliver).toHaveBeenCalledTimes(role === 'manager' ? 1 : 0);
  const args = vi.mocked(publish).mock.calls[0] as unknown[];
  expect(args[2]).toMatchObject({ title: 'Survey' });
  expect((args[2] as { remindAfterDays?: number }).remindAfterDays).toBe(role === 'manager' ? 2 : undefined);
});
