import schema from './resourceBudget.schema.json' with { type: 'json' };

export function resourceBudgetManifestSchema(v1) {
  return { ...v1, properties: { ...v1.properties, resourceBudget: schema } };
}
