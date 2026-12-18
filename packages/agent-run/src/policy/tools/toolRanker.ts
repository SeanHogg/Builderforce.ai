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

/**
 * The product-vocabulary expansion of a field: the words a USER would say for the catalog
 * words in `text`, minus the field's own stems, so a term the user typed verbatim scores on
 * the field itself and never twice. Equivalence classes are symmetric, so expanding the
 * catalog side matches exactly the queries that expanding the query side would.
 */
function synonymText(text: string): string {
  return [...expandWithSynonyms(lexicalStems(text))].join(" ");
}

/**
 * The weighted fields one tool is scored on. The NAME is weighted far above the
 * description: `builtin_tasks_list` matching "tasks" is a much stronger signal than the
 * word appearing somewhere in prose. The synonym fields carry the product vocabulary.
 */
function toolFields(tool: ToolSchemaLike): LexicalField[] {
  const name = tool.function?.name ?? "";
  if (!name) return [];
  const description = tool.function?.description ?? "";
  return [
    { text: name, weight: NAME_HIT },
    { text: synonymText(name), weight: NAME_SYNONYM_HIT },
    { text: description, weight: DESCRIPTION_HIT },
    { text: synonymText(description), weight: DESCRIPTION_HIT },
  ];
}

/**
 * The tools of `tools` that MATCH `query`, best first, ties in input (catalog) order. A tool that scores zero is left out: the
 * selector reaches it, if at all, through its catalog-order backfill.
 */
export function relevantTools<T extends ToolSchemaLike>(tools: readonly T[], query: string): T[] {
  return rankLexically(tools, query, toolFields, tools.length);
}
