/** The variables of a prompt object: the ones its card declares, else the `{{placeholders}}` its body uses. */

import type { PromptVariable } from '@/lib/builderforceApi';

const VARIABLE_NAME = /^[A-Za-z_][\w.-]{0,63}$/;
const PLACEHOLDER = /\{\{\s*([A-Za-z_][\w.-]{0,63})\s*\}\}/g;

/**
 * The variables a save sends, from the card's `variables` chips.
 *
 * The card holds NAMES (it renders as chips). The library holds `{name, description,
 * default}`. A name that survives keeps the description and default the library
 * already had, so a save made on the board does not erase documentation written on
 * the /prompts page. A card that declares none falls back to the `{{placeholders}}` in
 * the body, because a prompt saved with its placeholders undeclared cannot be filled
 * from a dataset column by the evaluation that is supposed to score it.
 */
export function promptVariablesFrom(cardVariables: unknown, body: string, previous: readonly PromptVariable[] = []): PromptVariable[] {
  const declared = Array.isArray(cardVariables)
    ? cardVariables.map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string') return (item as { name: string }).name;
      return '';
    })
    : [];
  const names = declared
    .map((name) => name.trim().replace(/^\{\{\s*|\s*\}\}$/g, ''))
    .filter((name) => VARIABLE_NAME.test(name));
  const source = names.length ? names : [...body.matchAll(PLACEHOLDER)].map((match) => match[1]!);
  const known = new Map(previous.map((variable) => [variable.name, variable]));
  return [...new Set(source)].slice(0, 50).map((name) => known.get(name) ?? { name });
}

/** The names a list editor starts from: the declared ones as stored, or the body's placeholders a save would send. */
export function promptVariableNamesOf(data: Readonly<Record<string, unknown>>): readonly unknown[] {
  if (Array.isArray(data.variables) && data.variables.length > 0) return data.variables;
  return promptVariablesFrom([], typeof data.body === 'string' ? data.body : '').map((variable) => variable.name);
}
