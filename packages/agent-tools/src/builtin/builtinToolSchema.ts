/**
 * The built-in tool catalogs' shared JSON-SCHEMA and ARGUMENT-COERCION helpers.
 *
 * Every `*ToolCatalog.ts` declares its tools with the same three primitive schemas, the same
 * object-schema builder and the same two argument coercions. Each used to paste its own copy
 * (fourteen of them); they live here once so a schema shape or a coercion rule changes in one place.
 */

export type Json = Record<string, unknown>;

/** Primitive JSON-schema fragments. */
export const S = { type: 'string' } as const;
export const N = { type: 'number' } as const;
export const B = { type: 'boolean' } as const;
/** An array of strings. */
export const SA = { type: 'array', items: S } as const;

/** An object schema over `properties`, with the `required` names (none by default). */
export const obj = (properties: Json, required: string[] = []): Json => ({ type: 'object', properties, required });

/** Text argument — absent/null becomes `''`. */
export const str = (v: unknown): string => String(v ?? '');
/** Numeric argument. */
export const num = (v: unknown): number => Number(v);
