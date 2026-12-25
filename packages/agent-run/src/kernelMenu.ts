/**
 * What a step's advertised menu (`TurnSelection.tools`) answers the dispatch checks, indexed ONCE per menu: whether it is the forced
 * change turn that offers the blocker report, and which tool names it offers. `beforeDispatch` asked both of the menu array for every
 * call (`includes` + `some`, a linear scan per call); the step's menu is a fresh array per step, so it is indexed on first use and
 * each later call of the step is one lookup. A menu that changed length since it was indexed is indexed again.
 */
import type { ToolSchema } from "@builderforce/agent-tools";
import { REPORT_BLOCKER_TOOL } from "./policy/guards/forced/blocker.js";

export interface MenuIndex {
  /** The menu offers the blocker report (`REPORT_BLOCKER_TOOL`, by identity, as the checks always compared it). */
  blocker: boolean;
  /** The tool names the menu offers. */
  names: ReadonlySet<string>;
}

const MENUS = new WeakMap<readonly ToolSchema[], { length: number; index: MenuIndex }>();

export function menuIndex(menu: readonly ToolSchema[]): MenuIndex {
  const seen = MENUS.get(menu);
  if (seen && seen.length === menu.length) return seen.index;
  const names = new Set<string>();
  let blocker = false;
  for (const tool of menu) {
    if (tool === REPORT_BLOCKER_TOOL) blocker = true;
    const name = tool.function?.name;
    if (name !== undefined) names.add(name);
  }
  const index: MenuIndex = { blocker, names };
  MENUS.set(menu, { length: menu.length, index });
  return index;
}
