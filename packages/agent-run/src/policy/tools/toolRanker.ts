/**
 * toolRanker — the ONE tool ranker every surface's per-turn selection uses (`selectTools.ts`).
 *
 * How a tool scores against the turn's text: the shared `rankLexically` from `@builderforce/agent-tools` (the same ranker the Worker's
 * `tool_search` uses), fed the product synonyms ({@link ./toolVocabulary}) as extra weighted fields. Moved here from the Brain
 * (`packages/brain-embedded/src/selectTools.ts`, which handed it to the selector as a `rank` override); the selector's own default
 * scorer it replaced is deleted, so the cloud, on-prem, the workforce and the Brain rank alike.
 *
 * Why a catalog is trimmed at all: the Brain's catalog has grown to ~300 tools, and most providers degrade sharply past ~128 tool
 * definitions - small free-pool models answer an oversized catalog with NO tool calls (a chart request answered "I do not have the task
 * status data", zero calls, three times running, with 308 tools advertised) - and every definition carries a JSON schema.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import { LEXICAL_WEIGHTS, lexicalStems, rankLexically, type LexicalField } from "@builderforce/agent-tools";
import { expandWithSynonyms } from "./toolVocabulary.js";

/** A catalog entry, in the shared OpenAI-style shape. */
export interface ToolSchemaLike {
  type?: string;
  function?: { name?: string; description?: string; parameters?: unknown };
}

/** Score for a tool NAME stem the user typed verbatim. */
const NAME_HIT = LEXICAL_WEIGHTS.name;
/**
 * Score for a tool NAME stem reached through {@link expandWithSynonyms} — a user who asked
 * about "tickets" matching `builtin_tasks_list`. Deliberately below {@link NAME_HIT} so
 * a tool the user named exactly always outranks one found by synonym, while still
 * scoring far above any description match: before this existed, the whole `tasks_*`
 * domain scored ZERO on a question about tickets and was left out of the advertised
 * set entirely.
 */
const NAME_SYNONYM_HIT = 7;
/** Score for a description stem. Prose is weak evidence either way, so an exact hit
 *  and a synonym hit are worth the same here. */
const DESCRIPTION_HIT = LEXICAL_WEIGHTS.description;

// Reuse unchanged schema fields across turns. Each query still ranks its own granted catalog.
const indexed = new WeakMap<ToolSchemaLike, { name: string; description: string; fields: LexicalField[] }>();

function toolFields(tool: ToolSchemaLike): LexicalField[] {
  const name = tool.function?.name ?? "";
  if (!name) return [];
  const description = tool.function?.description ?? "";
  const previous = indexed.get(tool);
  if (previous?.name === name && previous.description === description) return previous.fields;
  const fields: LexicalField[] = [];
  for (const [text, weight, synonymWeight] of [[name, NAME_HIT, NAME_SYNONYM_HIT], [description, DESCRIPTION_HIT, DESCRIPTION_HIT]] as const) {
    const stems = lexicalStems(text);
    const synonyms = [...expandWithSynonyms(stems)].join(" ");
    fields.push({ text, stems, weight }, { text: synonyms, stems: lexicalStems(synonyms), weight: synonymWeight });
  }
  indexed.set(tool, { name, description, fields });
  return fields;
}

/**
 * The tools of `tools` that MATCH `query`, best first, ties in input (catalog) order. A tool that scores zero is left out: the
 * selector reaches it, if at all, through its catalog-order backfill.
 */
export function relevantTools<T extends ToolSchemaLike>(tools: readonly T[], query: string): T[] {
  return rankLexically(tools, query, toolFields, tools.length);
}
