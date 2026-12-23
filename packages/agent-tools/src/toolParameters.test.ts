import { describe, expect, it } from 'vitest';
import { CORE_TOOLS } from './core-tools.js';

// Strict tool grammars reject the entire request for one description-only argument,
// even when the model doesn't use the tool. Include nested parameters and alternatives.
function untyped(schema: unknown, path: string): string[] {
  if (!schema || typeof schema !== 'object') return [];
  const node = schema as Record<string, unknown>;
  const fields = Object.entries(node.properties ?? {});
  const problems = fields.flatMap(([name, sub]) => untyped(sub, path + '.' + name));
  if (node.items) problems.push(...untyped(node.items, path + '[]'));
  const choices = [node.anyOf, node.oneOf, node.allOf].filter(Array.isArray).flat();
  for (const choice of choices) problems.push(...untyped(choice, path));
  if (node.description && !node.type && !choices.length && !node.enum && !node.$ref && !('const' in node)) {
    problems.push(path);
  }
  return problems;
}

describe('core tool schemas', () => {
  it('rejects description-only properties in nested arrays', () => {
    const items = { properties: { id: { description: 'Identifier' } } };
    expect(untyped({ type: 'array', items }, 'rows')).toEqual(['rows[].id']);
  });

  it('declares the shape of each described argument for strict providers', () => {
    expect(CORE_TOOLS.flatMap(tool => untyped(tool.schema.function.parameters, tool.name))).toEqual([]);
  });
});
