import { integrationsTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * integrations built-in tools — the `integrations` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { integrationCredentialSecret } from '../../integrations/integrationCredentialSecret';
import { and, eq, desc } from 'drizzle-orm';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import { integrationCredentials } from '../../../infrastructure/database/schema';
import { encryptCredentials } from '../../integrations/credentialCrypto';
import { MigrationService, type ImportMode } from '../../migration/MigrationService';
import { createMigrationStore } from '../../migration/migrationStore';
import { buildMigrationProviderFactory } from '../../migration/buildProviderFactory';
import { BOARD_PROVIDERS, DISCOVERY_PROVIDER_IDS } from '../../boardsync/providerCatalog';
import { str } from '../builtinToolSchema';
import { requireEnv, type BuiltinTool } from '../builtinToolContext';
import { markTested, migrationRunProvider } from './shared';

export const INTEGRATIONS_TOOLS: BuiltinTool[] = [
  // ---- Integrations + Platform migration (Jira/Monday/Rally/GitLab/Bitbucket/GitHub → BuilderForce) ----
  // The Brain can drive the whole "connect → test → migrate" flow: create a
  // credential, validate it, then discover→map→stage→commit a migration run.
  { ...definitions['integrations.providers'], run: async () => ({ providers: BOARD_PROVIDERS, migratable: DISCOVERY_PROVIDER_IDS }) },
  { ...definitions['integrations.list'], run: (ctx) => ctx.db.select({ id: integrationCredentials.id, provider: integrationCredentials.provider, name: integrationCredentials.name, baseUrl: integrationCredentials.baseUrl, isEnabled: integrationCredentials.isEnabled, lastTestOk: integrationCredentials.lastTestOk, lastTestedAt: integrationCredentials.lastTestedAt }).from(integrationCredentials).where(eq(integrationCredentials.tenantId, ctx.tenantId)).orderBy(desc(integrationCredentials.createdAt)).limit(200) },
  {
    ...definitions['integrations.create_credential'],
    run: async (ctx, a) => {
      const env = requireEnv(ctx);
      const secret = integrationCredentialSecret(env);
      const { enc, iv } = await encryptCredentials(a.credentials as Record<string, unknown>, secret, ctx.tenantId);
      const [row] = await ctx.db.insert(integrationCredentials).values({ tenantId: ctx.tenantId, provider: str(a.provider) as never, name: str(a.name).trim(), baseUrl: a.baseUrl != null ? str(a.baseUrl) : null, credentialsEnc: enc, iv, isEnabled: true }).returning({ id: integrationCredentials.id, provider: integrationCredentials.provider, name: integrationCredentials.name });
      return row;
    },
  },
  {
    ...definitions['integrations.test'],
    run: async (ctx, a) => {
      const env = requireEnv(ctx);
      const [cred] = await ctx.db.select().from(integrationCredentials).where(and(eq(integrationCredentials.id, str(a.credentialId)), eq(integrationCredentials.tenantId, ctx.tenantId))).limit(1);
      if (!cred) throw new Error('Integration credential not found');
      const factory = await buildMigrationProviderFactory(ctx.db, env, ctx.tenantId, cred.provider, cred.id);
      if (!factory) { await markTested(ctx, cred.id, false); return { ok: false, message: 'Could not load credential' }; }
      try {
        const provider = factory(null);
        let projectCount: number | undefined;
        if (typeof provider.discover === 'function') projectCount = (await provider.discover()).projects.length;
        else await provider.fetchTicketsSince(null);
        await markTested(ctx, cred.id, true);
        return { ok: true, message: 'Connected', ...(projectCount != null ? { projectCount } : {}) };
      } catch (e) {
        await markTested(ctx, cred.id, false);
        return { ok: false, message: e instanceof Error ? e.message : 'Connection failed' };
      }
    },
  },
  {
    ...definitions['migrations.start'],
    run: async (ctx, a) => {
      const env = requireEnv(ctx);
      if (!DISCOVERY_PROVIDER_IDS.includes(str(a.provider))) throw new Error(`Migration is available for: ${DISCOVERY_PROVIDER_IDS.join(', ')}`);
      const factory = await buildMigrationProviderFactory(ctx.db, env, ctx.tenantId, str(a.provider), str(a.credentialId));
      if (!factory) throw new Error('Could not load integration credentials');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const svc = new MigrationService(createMigrationStore(ctx.db, ctx.env));
      const mode = (['migrate', 'sync', 'both'] as ImportMode[]).includes(a.mode as ImportMode) ? (a.mode as ImportMode) : 'both';
      return svc.startRun({ tenantId: ctx.tenantId, segmentId: seg, provider: str(a.provider), credentialId: str(a.credentialId), mode, createdBy: ctx.userId ?? null }, factory(null));
    },
  },
  { ...definitions['migrations.list'], run: (ctx) => new MigrationService(createMigrationStore(ctx.db, ctx.env)).listRuns(ctx.tenantId) },
  { ...definitions['migrations.get'], run: (ctx, a) => new MigrationService(createMigrationStore(ctx.db, ctx.env)).getDetail(str(a.id), ctx.tenantId) },
  {
    ...definitions['migrations.set_mappings'],
    run: (ctx, a) => new MigrationService(createMigrationStore(ctx.db, ctx.env)).setMappings(str(a.id), ctx.tenantId, { projects: a.projects as never, types: a.types as never, users: a.users as never, items: a.items as never }),
  },
  {
    ...definitions['migrations.stage'],
    run: async (ctx, a) => {
      const { svc, factory } = await migrationRunProvider(ctx, str(a.id));
      return svc.stageItems(str(a.id), ctx.tenantId, factory);
    },
  },
  {
    ...definitions['migrations.commit'],
    run: async (ctx, a) => {
      const { svc, factory } = await migrationRunProvider(ctx, str(a.id));
      return svc.commit(str(a.id), ctx.tenantId, factory);
    },
  },
  {
    ...definitions['migrations.rollback'],
    run: (ctx, a) => new MigrationService(createMigrationStore(ctx.db, ctx.env)).rollback(str(a.id), ctx.tenantId),
  },
];
