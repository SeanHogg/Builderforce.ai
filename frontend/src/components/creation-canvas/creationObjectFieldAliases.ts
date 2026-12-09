import type { CreationObjectKind } from './types';

/**
 * The names a model commonly uses for a kind's field, mapped to the field the kind declares.
 *
 * Measured 2026-12-08: "create an agent workforce" sent six `agent` objects with
 * `role`, `skills` and `bio`. The kind declares neither, so the sanitizer dropped them
 * and every agent stayed "Needs setup" with empty instructions. A persona is what
 * `personality` holds and a duty list is what `instructions` holds, so the common
 * shapes land there instead of vanishing.
 *
 * DATA, not branches: add a kind or an alias by adding a row. An alias never overrides
 * the declared field when the caller sent that too, and only string or string-array
 * values are folded (anything else is reported as dropped).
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
    // Any other unusable value stays in `next`, so the sanitizer drops it and it is reported.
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
