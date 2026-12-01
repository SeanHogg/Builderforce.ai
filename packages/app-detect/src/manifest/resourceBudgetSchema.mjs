import schema from './resourceBudget.schema.json' with { type: 'json' };

export function resourceBudgetManifestSchema(v1) {
  return { ...v1, properties: { ...v1.properties, resourceBudget: schema } };
}

/** Product-host declarations in addition to the pinned runtime's manifest. */
export function previewManifestSchema(v1) {
  const base = resourceBudgetManifestSchema(v1);
  const egress = v1.properties.egress ?? {
    type: 'array', items: { type: 'string', pattern: '^(https|wss)://' },
    description: 'Requested network origins. Each origin must be granted by the preview host.',
  };
  const overrides = v1.$defs.overrides;
  return {
    ...base,
    properties: { ...base.properties, egress },
    $defs: {
      ...base.$defs,
      overrides: { ...overrides, properties: { ...overrides.properties, egress } },
    },
  };
}
