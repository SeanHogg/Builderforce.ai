/**
 * What a step's advertised menu (`TurnSelection.tools`) answers the dispatch checks, indexed ONCE per menu: whether it is the forced
 * change turn that offers the blocker report, and which tool names it offers. `beforeDispatch` asked both of the menu array for every
 * call (`includes` + `some`, a linear scan per call); the step's menu is a fresh array per step, so it is indexed on first use and
 * each later call of the step is one lookup plus one reference compare per offered schema.
 *
 * The index is kept against a copy of the menu's schemas, so a menu that changed in any way since it was indexed (grown, shrunk, or a
 * schema swapped for another at the same length) is indexed again, never answered stale. The names are the shared `toolNameSet`
 * (`@builderforce/agent-tools`), built over that copy, which nothing else holds or edits.
 */
import { toolNameSet, type ToolSchema } from "@builderforce/agent-tools";
import { REPORT_BLOCKER_TOOL } from "./policy/guards/forced/blocker.js";

export interface MenuIndex {
  /** The menu offers the blocker report (`REPORT_BLOCKER_TOOL`, by identity, as the checks always compared it). */
  blocker: boolean;
  /** The tool names the menu offers. */
  names: ReadonlySet<string>;
}

const MENUS = new WeakMap<readonly ToolSchema[], { schemas: readonly ToolSchema[]; index: MenuIndex }>();

function sameSchemas(a: readonly ToolSchema[], b: readonly ToolSchema[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

export function menuIndex(menu: readonly ToolSchema[]): MenuIndex {
  const seen = MENUS.get(menu);
  if (seen && sameSchemas(seen.schemas, menu)) return seen.index;
  const schemas = [...menu];
  const index: MenuIndex = { blocker: schemas.includes(REPORT_BLOCKER_TOOL), names: toolNameSet(schemas, (tool) => tool.function?.name) };
  MENUS.set(menu, { schemas, index });
  return index;
}
