export function resourceBudgetManifestSchema<T extends { properties: object }>(v1: T):
  T & { properties: { resourceBudget: typeof import('./resourceBudget.schema.json') } };
