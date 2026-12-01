import schema from './resourceBudget.schema.json';

export type ResourceBudget = Record<keyof typeof schema.properties, number>;

export function readResourceBudget(manifest: object): { budget?: ResourceBudget; issue?: string } {
  if (!('resourceBudget' in manifest)) return {};
  const value = manifest.resourceBudget;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { issue: 'resourceBudget' };
  for (const [key, rule] of Object.entries(schema.properties)) {
    const amount = (value as Record<string, unknown>)[key];
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < rule.minimum || amount > rule.maximum) {
      return { issue: 'resourceBudget.' + key };
    }
  }
  const extra = Object.keys(value).find((key) => !Object.hasOwn(schema.properties, key));
  return extra ? { issue: 'resourceBudget.' + extra } : { budget: value as ResourceBudget };
}
