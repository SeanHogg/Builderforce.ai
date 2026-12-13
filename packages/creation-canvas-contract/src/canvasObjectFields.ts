/**
 * What an authored patch may carry, per object kind — ONE owner for the browser's registry and the server reducer (WC-G022).
 *
 * The rules that turn a model's `fields` into storable data are here, as pure code: which keys are secrets and never held,
 * how deep and wide a patch may be, how a model's common field names (`role`, `skills`) fold into the names a kind declares,
 * and the sanitiser that keeps only a kind's accepted fields. The browser registry (`creationObjectRegistry`) calls
 * `sanitizeCanvasObjectFields` with the field list it derives from the contract's vocabulary
 * (`canvasObjectFieldVocabulary.ts`, the one owner of the hand-authored kinds' fields); the API's canvas tools call it with
 * the SAME lists.
 */
import type { CreationObjectKind } from './objectKinds.js';

/**
 * Array length a model-facing patch may carry, unless a field below raises it. A field whose own validator admits more lists
 * its path here (`<field>.<key>…`) so the two limits cannot silently disagree.
 */
export const DEFAULT_MUTATION_ARRAY_CAP = 500;
export const MUTATION_ARRAY_CAPS: Readonly<Record<string, number>> = {
  // `cadState` accepts 5000 shapes (MAX_SHAPES); the default cap would drop shape 501 onwards from a valid patch.
  'cadState.shapes': 5000,
};

const SENSITIVE_MUTATION_KEY = /(?:secret|token|password|credential|authorization|api.?key|cookie)/i;

/** Whether a patch key names a secret the canvas must never hold. */
export function isSensitiveMutationKey(key: string): boolean {
  return SENSITIVE_MUTATION_KEY.test(key);
}

/**
 * How deep an LLM-authored patch may nest before the rest is dropped. Breadth bounds the payload (500 array items, 100 object
 * keys, 40k-character strings); depth only has to clear the deepest legitimate shape (`course → modules → lessons → …`).
 */
export const MAX_MUTATION_DEPTH = 8;

/** One authored value, bounded and stripped of secrets; undefined when it cannot be kept. */
export function sanitizeCanvasFieldValue(value: unknown, depth = 0, path = ''): unknown {
  if (value == null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return value.slice(0, 40_000);
  if (depth >= MAX_MUTATION_DEPTH) return undefined;
  if (Array.isArray(value)) return value.slice(0, MUTATION_ARRAY_CAPS[path] ?? DEFAULT_MUTATION_ARRAY_CAP).map((item) => sanitizeCanvasFieldValue(item, depth + 1, path)).filter((item) => item !== undefined);
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).slice(0, 100).flatMap(([key, item]) => {
    if (SENSITIVE_MUTATION_KEY.test(key)) return [];
    const safe = sanitizeCanvasFieldValue(item, depth + 1, path ? `${path}.${key}` : key);
    return safe === undefined ? [] : [[key, safe]];
  }));
  return undefined;
}

/**
 * The names a model commonly uses for a kind's field, mapped to the field the kind declares (a persona is what `personality`
 * holds, a duty list is what `instructions` holds). DATA: add a kind or an alias by adding a row. An alias never overrides the
 * declared field when the caller sent that too, and only string or string-array values are folded.
 */
export const CREATION_FIELD_ALIASES: Partial<Record<CreationObjectKind, Readonly<Record<string, string>>>> = {
  agent: {
    role: 'personality',
    bio: 'personality',
    persona: 'personality',
    description: 'personality',
    skills: 'instructions',
    responsibilities: 'instructions',
    duties: 'instructions',
    prompt: 'instructions',
    systemPrompt: 'instructions',
  },
};

function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '').map((item) => item.trim()).join('\n');
  return '';
}

export interface AliasedFields {
  /** The input with each alias folded into its declared field and the alias keys removed. */
  readonly fields: Record<string, unknown>;
  /** The alias keys that were folded, mapped to the declared field they went to. */
  readonly folded: Readonly<Record<string, string>>;
  /** Aliases that were NOT used because the declared field was also sent, mapped to why. */
  readonly ignored: Readonly<Record<string, string>>;
}

/** Fold a kind's aliased keys into its declared fields. Kinds with no aliases return the input unchanged. */
export function applyFieldAliases(kind: CreationObjectKind, fields: Record<string, unknown>): AliasedFields {
  const aliases = CREATION_FIELD_ALIASES[kind];
  if (!aliases) return { fields, folded: {}, ignored: {} };
  const next: Record<string, unknown> = { ...fields };
  const folded: Record<string, string> = {};
  const ignored: Record<string, string> = {};
  const gathered: Record<string, string[]> = {};
  for (const [alias, target] of Object.entries(aliases)) {
    if (!(alias in fields)) continue;
    const text = asText(fields[alias]);
    // An empty string/list says nothing: removed, and not worth reporting.
    if (!text && (typeof fields[alias] === 'string' || Array.isArray(fields[alias]))) { delete next[alias]; continue; }
    // Any other unusable value stays in `next`, so the sanitiser drops it and it is reported.
    if (!text) continue;
    delete next[alias];
    // A caller who sent the declared field itself wins; the alias is REPORTED as ignored.
    if (asText(fields[target])) { ignored[alias] = `${alias} ignored: ${target} was also set`; continue; }
    folded[alias] = target;
    (gathered[target] ??= []).push(text);
  }
  for (const [target, parts] of Object.entries(gathered)) next[target] = parts.join('\n\n');
  return { fields: next, folded, ignored };
}

/** Keep only the fields `allowed` names (after folding aliases), bounded and secret-free. */
export function sanitizeCanvasObjectFields(kind: CreationObjectKind, value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const accepted = new Set(allowed);
  return Object.fromEntries(Object.entries(applyFieldAliases(kind, value as Record<string, unknown>).fields).flatMap(([key, item]) => {
    if (!accepted.has(key) || SENSITIVE_MUTATION_KEY.test(key)) return [];
    const safe = sanitizeCanvasFieldValue(item, 0, key);
    return safe === undefined ? [] : [[key, safe]];
  }));
}
