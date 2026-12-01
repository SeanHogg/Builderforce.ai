export function resourceBudgetManifestSchema<T extends { properties: object }>(v1: T):
  T & { properties: { resourceBudget: typeof import('./resourceBudget.schema.json') } };

export function previewManifestSchema<T extends { properties: object; $defs: object }>(v1: T):
  T & { properties: { resourceBudget: typeof import('./resourceBudget.schema.json'); egress: object } };
