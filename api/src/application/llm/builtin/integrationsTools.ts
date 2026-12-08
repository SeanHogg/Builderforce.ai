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
import { obj, S, str } from '../builtinToolSchema';
import { requireEnv, type BuiltinTool } from '../builtinToolContext';
import { markTested, migrationRunProvider } from './shared';

export const INTEGRATIONS_TOOLS: BuiltinTool[] = [
  // ---- Integrations + Platform migration (Jira/Monday/Rally/GitLab/Bitbucket/GitHub → BuilderForce) ----
  // The Brain can drive the whole "connect → test → migrate" flow: create a
  // credential, validate it, then discover→map→stage→commit a migration run.
  { tool: 'integrations.providers', mutates: false, description: 'List external systems that can be connected/migrated, with which support the migration wizard (discovery).', parameters: obj({}), run: async () => ({ providers: BOARD_PROVIDERS, migratable: DISCOVERY_PROVIDER_IDS }) },
  { tool: 'integrations.list', mutates: false, description: 'List this workspace\'s integration credentials (no secrets), including whether each is enabled.', parameters: obj({}), run: (ctx) => ctx.db.select({ id: integrationCredentials.id, provider: integrationCredentials.provider, name: integrationCredentials.name, baseUrl: integrationCredentials.baseUrl, isEnabled: integrationCredentials.isEnabled, lastTestOk: integrationCredentials.lastTestOk, lastTestedAt: integrationCredentials.lastTestedAt }).from(integrationCredentials).where(eq(integrationCredentials.tenantId, ctx.tenantId)).orderBy(desc(integrationCredentials.createdAt)).limit(200) },
  {
    tool: 'integrations.create_credential', mutates: true,
    description: 'Store an encrypted integration credential (e.g. connect Bitbucket with an access token). credentials is a provider-specific bag — e.g. Jira {email,apiToken}+baseUrl; GitHub/Bitbucket/GitLab {accessToken}; monday/ClickUp {token}.',
    parameters: obj({ provider: S, name: S, baseUrl: S, credentials: { type: 'object' } }, ['provider', 'name', 'credentials']),
    run: async (ctx, a) => {
      const env = requireEnv(ctx);
      const secret = integrationCredentialSecret(env);
      const { enc, iv } = await encryptCredentials(a.credentials as Record<string, unknown>, secret, ctx.tenantId);
      const [row] = await ctx.db.insert(integrationCredentials).values({ tenantId: ctx.tenantId, provider: str(a.provider) as never, name: str(a.name).trim(), baseUrl: a.baseUrl != null ? str(a.baseUrl) : null, credentialsEnc: enc, iv, isEnabled: true }).returning({ id: integrationCredentials.id, provider: integrationCredentials.provider, name: integrationCredentials.name });
      return row;
    },
  },
  {
    tool: 'integrations.test', mutates: true,
    description: 'Validate/test a stored integration credential by connecting to the provider. Returns { ok, message, projectCount? }.',
    parameters: obj({ credentialId: S }, ['credentialId']),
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
    tool: 'migrations.start', mutates: true,
    description: 'Start a migration run: discover an external system\'s projects, item types and users into staging (nothing is imported yet). mode: migrate (one-time) | sync (ongoing) | both.',
    parameters: obj({ provider: S, credentialId: S, mode: S }, ['provider', 'credentialId']),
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
  { tool: 'migrations.list', mutates: false, description: 'List migration runs (history) for the workspace.', parameters: obj({}), run: (ctx) => new MigrationService(createMigrationStore(ctx.db, ctx.env)).listRuns(ctx.tenantId) },
  { tool: 'migrations.get', mutates: false, description: 'Get the full staging snapshot of a migration run (projects, item types, users, staged items).', parameters: obj({ id: S }, ['id']), run: (ctx, a) => new MigrationService(createMigrationStore(ctx.db, ctx.env)).getDetail(str(a.id), ctx.tenantId) },
  {
    tool: 'migrations.set_mappings', mutates: true,
    description: 'Set project (create/map/skip — map several external projects to the same BF project to COMBINE), item-type, user (invite/map/skip) and item-include mappings for a run.',
    parameters: obj({ id: S, projects: { type: 'array' }, types: { type: 'array' }, users: { type: 'array' }, items: { type: 'array' } }, ['id']),
    run: (ctx, a) => new MigrationService(createMigrationStore(ctx.db, ctx.env)).setMappings(str(a.id), ctx.tenantId, { projects: a.projects as never, types: a.types as never, users: a.users as never, items: a.items as never }),
  },
  {
    tool: 'migrations.stage', mutates: true,
    description: 'Pull the items for every non-skipped project into staging so they can be reviewed before import.',
    parameters: obj({ id: S }, ['id']),
    run: async (ctx, a) => {
      const { svc, factory } = await migrationRunProvider(ctx, str(a.id));
      return svc.stageItems(str(a.id), ctx.tenantId, factory);
    },
  },
  {
    tool: 'migrations.commit', mutates: true,
    description: 'Promote staged data into real projects/tasks/members and optional sync connections. Created artifacts retain run lineage and can be rolled back.',
    parameters: obj({ id: S }, ['id']),
    run: async (ctx, a) => {
      const { svc, factory } = await migrationRunProvider(ctx, str(a.id));
      return svc.commit(str(a.id), ctx.tenantId, factory);
    },
  },
  {
    tool: 'migrations.rollback', mutates: true,
    description: 'Atomically remove projects, tasks, and sync connections created by a completed migration. Pre-existing mapped projects and unrelated work are preserved.',
    parameters: obj({ id: S }, ['id']),
    run: (ctx, a) => new MigrationService(createMigrationStore(ctx.db, ctx.env)).rollback(str(a.id), ctx.tenantId),
  },
];
