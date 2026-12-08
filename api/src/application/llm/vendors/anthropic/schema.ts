import { applySchemaDialect } from '../../jsonSchemaSanitize';

/**
 * JSON Schema keywords Anthropic's structured-outputs compiler REJECTS with a 400.
 *
 * Callers speak generic JSON Schema (the gateway's public surface is the OpenAI
 * `response_format: json_schema` shape), which permits numeric/length/array
 * constraints that Anthropic does not implement. Forwarding them verbatim 400s the
 * whole request — e.g. a `{type:'integer', minimum: 1}` property is enough to sink
 * an otherwise-valid call. The official Anthropic SDKs strip these client-side and
 * validate them locally; this translator is that layer for our gateway.
 *
 * Stripping is SAFE: these keywords only narrow an already-valid shape, so the
 * model still returns the right structure — the constraint just stops being
 * machine-enforced. That is strictly better than a 400.
 */
const UNSUPPORTED_SCHEMA_KEYWORDS: readonly string[] = [
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minLength', 'maxLength', 'pattern',
  'minItems', 'maxItems', 'uniqueItems',
  'minProperties', 'maxProperties',
];

/**
 * Anthropic's structured-output dialect, declared on the module (`schemaDialect`) so
 * the ONE metadata-driven sanitizer (`jsonSchemaSanitize.applySchemaDialect`) serves it
 * like every other strict vendor. Besides the stripped keywords, Anthropic requires
 * every object node to be CLOSED — `output_config.format.schema: For 'object' type,
 * 'additionalProperties' must be false` (400, 5x through 2026-10-10) whenever a caller's
 * Zod-serialised schema omitted it on a nested object.
 */
export const ANTHROPIC_SCHEMA_DIALECT = { stripKeywords: UNSUPPORTED_SCHEMA_KEYWORDS, closeObjects: true } as const;

/**
 * Rewrite a caller's JSON Schema into Anthropic's dialect: drop
 * {@link UNSUPPORTED_SCHEMA_KEYWORDS} and close every object node, recursively through
 * `properties`, `items`, `anyOf`/`oneOf`/`allOf`, `$defs`/`definitions`. Returns a new
 * object — the caller's schema is never mutated (it may be a shared/frozen constant).
 */
export function sanitizeAnthropicJsonSchema(schema: unknown): unknown {
  return applySchemaDialect(schema, ANTHROPIC_SCHEMA_DIALECT);
}
