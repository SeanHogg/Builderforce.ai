/** The read behind a `tenant_model:<slug>` ref: the model's row and what its artifact says about serving it. */
import { and, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../database/connection';
import { modelArtifacts, tenantModels } from '../database/schema';

/**
 * A tenant's model by slug with its registered artifact (null when it has none, or it is not the
 * tenant's), in one statement. `architecture` is the GGUF family the local engine must load: a LoRA
 * adapter's is its base's, joined by primary key beside the adapter's own row.
 */
export async function findTenantModelWithArtifact(db: Db, tenantId: number, slug: string) {
  const adapterBase = alias(modelArtifacts, 'adapter_base');
  const [hit] = await db
    .select({
      row: tenantModels,
      artifactFormat: modelArtifacts.format,
      artifactPrefix: modelArtifacts.r2Prefix,
      artifactArchitecture: sql<string | null>`coalesce(${adapterBase.architecture}, ${modelArtifacts.architecture})`,
    })
    .from(tenantModels)
    .leftJoin(modelArtifacts, and(eq(modelArtifacts.id, tenantModels.artifactId), eq(modelArtifacts.tenantId, tenantModels.tenantId)))
    .leftJoin(adapterBase, and(
      eq(modelArtifacts.format, 'lora-adapter'),
      eq(adapterBase.id, sql`coalesce(${modelArtifacts.adapterOf}, ${modelArtifacts.baseArtifactId})`),
      eq(adapterBase.tenantId, modelArtifacts.tenantId),
      eq(adapterBase.format, 'gguf'),
    ))
    .where(and(eq(tenantModels.tenantId, tenantId), eq(tenantModels.slug, slug)));
  if (!hit) return null;
  const artifact = hit.artifactFormat && hit.artifactPrefix
    ? { format: hit.artifactFormat, r2Prefix: hit.artifactPrefix, architecture: hit.artifactArchitecture }
    : null;
  return { row: hit.row, artifact };
}
