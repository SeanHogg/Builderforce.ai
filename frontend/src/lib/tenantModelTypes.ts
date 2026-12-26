/**
 * A tenant "LLM" as the `/api/llm/models` API sends and takes it. The calls are `tenantModelApi` in
 * `builderforceApi.ts`.
 */

/** A tenant "LLM" — a named, reusable model config (migration 0211). */
export interface TenantModel {
  id: string;
  slug: string;
  /** The ref any surface selects it by: `tenant_model:<slug>`. */
  ref: string;
  name: string;
  baseModel: string | null;
  systemPrompt: string | null;
  params: Record<string, unknown>;
  personaId: string | null;
  providerKey: string | null;
  trainedModelRef: string | null;
  visibility: 'private' | 'tenant';
  updatedAt: string;
  /** Why no engine can serve it (the list only, decided by the API); null or absent = not known to be refused. */
  unavailableReason?: 'architecture_unsupported' | null;
}

export interface TenantModelInput {
  name: string;
  baseModel?: string | null;
  systemPrompt?: string | null;
  params?: Record<string, unknown> | null;
  personaId?: string | null;
  providerKey?: string | null;
  trainedModelRef?: string | null;
  visibility?: 'private' | 'tenant';
}
