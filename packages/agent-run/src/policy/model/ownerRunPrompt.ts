/**
 * policy/model/ownerRunPrompt — an OWNER run's system prompt: the engineering standards (D8 §2.2) when the run can change code,
 * under the tenant model's directives.
 *
 * THE one seam the cloud owner run (`cloudRunHost`) and the on-prem owner run (`runOnPremAgent`) call. A child run never passes
 * through here: its block is decided by role in `prepareChildStart`, so no run carries the block twice.
 *
 * No `node:*` imports, no DOM.
 */

import { standardsSection, type PolicyGate } from "@builderforce/agent-tools";
import { isToolWithheld } from "../tools/gates.js";
import { withModelDirectives } from "./directives.js";
import { canChangeCode } from "./reask.js";

/** What an owner run is offered: its catalog's tool names and the governance gates that withhold some of them. */
export interface OwnerRunCatalog {
  toolNames: readonly string[];
  gates?: readonly PolicyGate[];
}

/**
 * Whether an owner run can change code: {@link canChangeCode} over its catalog AFTER the gates withhold what they block (the
 * question the agent's tool catalog asks every turn, `isToolWithheld`). THE rule both owner hosts read.
 */
export function ownerRunChangesCode(catalog: OwnerRunCatalog): boolean {
  return canChangeCode(catalog.toolNames.filter((name) => !isToolWithheld(catalog.gates, name)));
}

/**
 * `withModelDirectives` over the run's prompt, with the standards block appended after it when the owner's gated catalog can
 * change code ({@link ownerRunChangesCode}). `catalog` absent: a sub-agent's run, whose block was decided by role, gets none.
 * `standardsOverride`: the bound repository's `.builderforce/standards.md`, whose text replaces the registry's (`standardsSection`).
 * An empty prompt carries the block alone, with no leading blank line. `systemPrompt` must not carry the standards already: the
 * cloud prepares it from the run-context envelope without its standards block (`withoutStandardsBlock`).
 */
export function ownerRunSystemPrompt(
  systemPrompt: string,
  directives: string | null | undefined,
  catalog: OwnerRunCatalog | undefined,
  standardsOverride?: string,
): string {
  const changesCode = catalog !== undefined && ownerRunChangesCode(catalog);
  const prompt = changesCode ? [systemPrompt, standardsSection(standardsOverride)].filter(Boolean).join("\n\n") : systemPrompt;
  return withModelDirectives(prompt, directives);
}
