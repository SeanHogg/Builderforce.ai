import { StatusError } from '../../domain/shared/errors';

interface TenantModelTarget {
  slug: string;
  serving?: { kind: 'cloud' } | { kind: 'local-only'; format: string; artifactId: string };
}

/** Reject a device-only artifact before cloud routing can substitute the plan default. */
export function assertCloudServable(model?: TenantModelTarget | null): void {
  if (model?.serving?.kind !== 'local-only') return;
  const { artifactId, format } = model.serving;
  throw new StatusError(
    `Model ${model.slug} uses ${format} weights and must run on a device.`,
    422,
    { fields: { code: 'model_runs_on_device', format, artifactId } },
  );
}
