/** What `sessionAgents*.pglite.test.ts` replace: who is signed in, storage billing, the schedule alarm and notifications. */
type MockContext = { req: { header(name: string): string | undefined }; set(key: string, value: unknown): void };
type Next = () => Promise<void>;

/** The signed-in person is whoever the request's `x-*` headers say. */
export const authMiddlewareMock = {
  authMiddleware: async (c: MockContext, next: Next) => {
    c.set('tenantId', Number(c.req.header('x-tenant')));
    c.set('userId', c.req.header('x-user'));
    c.set('tokenJti', c.req.header('x-jti'));
    await next();
  },
  requireRole: () => async (_c: unknown, next: Next) => next(),
};
export const storageCapMock = { assertTenantStorageAvailable: async () => undefined };
export const armSchedulesMock = { armObjectSchedulesFor: async () => undefined };
export const approvalNotifierMock = { notifyApprovalRequested: async () => undefined, notifyRequesterOfOwnApproval: async () => undefined };
