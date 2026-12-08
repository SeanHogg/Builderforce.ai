import { and, eq, inArray, ne } from 'drizzle-orm';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { HonoEnv } from '../../env';
import { buildDatabase } from '../../infrastructure/database/connection';
import { tenantLlmProviderKeys, tenantMembers } from '../../infrastructure/database/schema';
import { isSupportedProvider, type LlmProvider } from './llmProviderCatalog';

type Env = HonoEnv['Bindings'];

/**
 * Cross-workspace detection: of `providers`, which does the SAME user have connected
 * under a DIFFERENT active tenant than `tenantId`? This is the "you connected Claude in
 * another workspace" case — a BYO credential is tenant-scoped (never shared), so a run in
 * the wrong workspace silently falls back. Returns the subset connected elsewhere.
 *
 * ONE indexed query over the user's OTHER active tenant memberships (bounded, PK/idx
 * joins). Callers gate it to the rare case (this tenant has NO usable credential) so it
 * never runs on the common connected path, and cache the result per user.
 */
export async function providersConnectedInOtherWorkspaces(
  env: Env,
  userId: string,
  tenantId: number,
  providers: readonly LlmProvider[],
): Promise<LlmProvider[]> {
  if (!userId || providers.length === 0) return [];
  try {
    const db = buildDatabase(env);
    const rows = await db
      .selectDistinct({ provider: tenantLlmProviderKeys.provider })
      .from(tenantLlmProviderKeys)
      .innerJoin(tenantMembers, eq(tenantMembers.tenantId, tenantLlmProviderKeys.tenantId))
      .where(and(
        eq(tenantMembers.userId, userId),
        eq(tenantMembers.isActive, true),
        ne(tenantLlmProviderKeys.tenantId, tenantId),
        inArray(tenantLlmProviderKeys.provider, providers as readonly string[] as string[]),
      ));
    return rows.map((r) => r.provider).filter(isSupportedProvider);
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/tenantProviderKeyService.ts', operation: 'providersConnectedInOtherWorkspaces', context: { tenantId } });
    return [];
  }
}
