/**
 * The module doubles every pack-portability acceptance test needs (MEM-04 / MEM-13), in ONE place: the composition answers the
 * in-memory platform's ports and the fact writer writes the held fact table (`knowledgePackPlatform.holder.test-util.ts`); the
 * version bump, the superadmin flag, project ownership and the auth middleware are inert. Everything else is the real code.
 *
 * Import it FIRST in the test file (before anything that loads the application), so these mocks are registered before the
 * modules they replace are evaluated.
 */
import { vi } from 'vitest';

vi.mock('../../application/llm/projectFactsWrite', async () => ({
  upsertProjectFacts: (await import('./knowledgePackPlatform.holder.test-util')).heldUpsertProjectFacts,
  deleteProjectFact: vi.fn(async () => true),
}));
vi.mock('../../application/knowledge/knowledgeVersion', () => ({ bumpKnowledgeVersion: vi.fn(async () => undefined), knowledgeVersion: vi.fn() }));
vi.mock('../../infrastructure/auth/superadminFlag', () => ({ resolveIsSuperadmin: vi.fn(async () => false) }));
vi.mock('../../application/project/projectOwnership', () => ({ projectInTenantCached: vi.fn(async () => true) }));
vi.mock('../../application/knowledge/knowledgeComposition', async () => {
  const { held } = await import('./knowledgePackPlatform.holder.test-util');
  return { knowledgePortsFor: () => held.ports };
});
vi.mock('../middleware/authMiddleware', () => ({ authMiddleware: async (_c: unknown, next: () => Promise<void>) => { await next(); } }));
