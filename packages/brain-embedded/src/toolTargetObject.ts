/**
 * WHICH BOARD OBJECT A TOOL CALL IS ABOUT — the ONE reading of a call's arguments for it, shared by the live activity
 * (`runActivity.ts`, `composingActivity.ts`: the in-flight call names its object) and the Canvas World (`worldToolPlace`:
 * the agent stands at that object's place). A canvas tool names the ONE object it works on under one of these keys: a
 * build or card call `objectId`, a diagram generated from an object `sourceObjectId`, a link `sourceId`.
 *
 * Pure: no React, no I/O.
 */

/** The argument keys that name the board object a call works on, in the order they are read. */
export const TOOL_OBJECT_ARGS = ['objectId', 'sourceObjectId', 'sourceId'] as const;
export type ToolObjectArg = (typeof TOOL_OBJECT_ARGS)[number];

/** Every object id a call's parsed arguments name, in {@link TOOL_OBJECT_ARGS} order (trimmed, blanks dropped). */
export function toolObjectIds(args: unknown): string[] {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return [];
  const record = args as Record<string, unknown>;
  const ids: string[] = [];
  for (const key of TOOL_OBJECT_ARGS) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) ids.push(value.trim());
  }
  return ids;
}

/**
 * A `"<key>": "<id>"` pair as the arguments stream in (a JSON prefix no parser can read yet), for every key of
 * {@link TOOL_OBJECT_ARGS}. An escaped quote (`\"objectId\"`, inside a file's content) is not a match, and an id counts
 * only once its closing quote has arrived.
 */
const STREAMED_OBJECT_ARG = new RegExp(`(?<!\\\\)"(${TOOL_OBJECT_ARGS.join('|')})"\\s*:\\s*"([^"\\\\]+)"`, 'g');

/** The object ids complete so far in a streamed arguments text, by key (the first value of each key wins). */
export function streamedObjectIds(argsText: string): Partial<Record<ToolObjectArg, string>> {
  const found: Partial<Record<ToolObjectArg, string>> = {};
  for (const match of argsText.matchAll(STREAMED_OBJECT_ARG)) {
    const key = match[1] as ToolObjectArg, id = match[2]?.trim();
    if (id && !found[key]) found[key] = id;
  }
  return found;
}

/** The first id, in {@link TOOL_OBJECT_ARGS} order, of what has been found by key. */
export function firstObjectId(found: Partial<Record<ToolObjectArg, string>>): string | undefined {
  for (const key of TOOL_OBJECT_ARGS) if (found[key]) return found[key];
  return undefined;
}
