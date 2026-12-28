import type { Json } from '../builtinToolSchema.js';

/** Some domain schemas use host-owned enums. The API supplies those fields at binding time. */
type Metadata = { mutates: boolean; description?: string; parameters?: Json };

export function named<T extends Record<string, Metadata>>(definitions: T) {
  return Object.fromEntries(Object.entries(definitions).map(([tool, fields]) =>
    [tool, { tool, ...fields }])) as { [K in keyof T]: T[K] & { tool: K } };
}
