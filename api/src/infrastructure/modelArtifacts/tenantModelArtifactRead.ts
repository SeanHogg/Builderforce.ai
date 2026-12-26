/** The reads that need a tenant model's row and what its artifact says about serving it, each in one statement. */
import { and, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../database/connection';
import { modelArtifacts, tenantModels } from '../database/schema';

const adapterBase = alias(modelArtifacts, 'adapter_base');

/**
 * The GGUF family the local engine must load. A LoRA adapter's is its BASE's, and null when the base
 * is not one of the tenant's artifacts: what the adapter itself declares names another thing (a
 * training class, `Qwen3ForCausalLM`), and the device never reads it either.
 */
const servedArchitecture = sql<string | null>`case when ${modelArtifacts.format} = 'lora-adapter' then ${adapterBase.architecture} else ${modelArtifacts.architecture} end`;

/** The tenant's models, each beside its registered artifact and an adapter's base (both by primary key). */
function modelsWithArtifact(db: Db) {
  return db
    .select({
      row: tenantModels,
      artifactFormat: modelArtifacts.format,
      artifactPrefix: modelArtifacts.r2Prefix,
      artifactArchitecture: servedArchitecture,
    })
    .from(tenantModels)
    .leftJoin(modelArtifacts, and(eq(modelArtifacts.id, tenantModels.artifactId), eq(modelArtifacts.tenantId, tenantModels.tenantId)))
    .leftJoin(adapterBase, and(
      sql`${modelArtifacts.format} = 'lora-adapter'`,
      eq(adapterBase.id, sql`coalesce(${modelArtifacts.adapterOf}, ${modelArtifacts.baseArtifactId})`),
      eq(adapterBase.tenantId, modelArtifacts.tenantId),
      sql`${adapterBase.format} = 'gguf'`,
    ));
}

type Hit = Awaited<ReturnType<typeof modelsWithArtifact>>[number];

/** The row and its artifact: null when it has none, or it is not the tenant's. */
const withArtifact = ({ row, artifactFormat, artifactPrefix, artifactArchitecture }: Hit) => ({
  row,
  artifact: artifactFormat && artifactPrefix ? { format: artifactFormat, r2Prefix: artifactPrefix, architecture: artifactArchitecture } : null,
});

/** A tenant's model by slug with its registered artifact. */
export async function findTenantModelWithArtifact(db: Db, tenantId: number, slug: string) {
  const [hit] = await modelsWithArtifact(db).where(and(eq(tenantModels.tenantId, tenantId), eq(tenantModels.slug, slug)));
  return hit ? withArtifact(hit) : null;
}

/** A tenant's models with their registered artifacts, last updated first, at most `limit`. */
export async function listTenantModelsWithArtifact(db: Db, tenantId: number, limit: number) {
  const hits = await modelsWithArtifact(db).where(eq(tenantModels.tenantId, tenantId)).orderBy(desc(tenantModels.updatedAt)).limit(limit);
  return hits.map(withArtifact);
}
