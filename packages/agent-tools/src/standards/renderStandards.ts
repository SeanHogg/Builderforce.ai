/**
 * The engineering standards as the model reads them (D8 §2.2): ONE compact block, grouped by section, rendered from the registry
 * (`engineeringStandards.ts`). Each surface adds it in the ONE place it composes a code-capable run's instructions — a sub-agent's
 * standing instructions (agent-run `prepareChildStart`, by role), the editor/browser opening (brain-embedded `assembleOpening`), the
 * cloud and on-prem owner run (agent-run `ownerRunSystemPrompt`) — and the run-context envelope's `governance:standards` block
 * (`@builderforce/run-context` `standardsBlock`) wraps the same text for the surfaces that read only the envelope. Every one renders
 * through {@link standardsSection}, so a repository's `.builderforce/standards.md` replaces the text the same way on all of them.
 * Model-facing prompt text, not UI. Pure.
 */

import { delegationRole, type ModelRole } from "../modelRoles.js";
import { ENGINEERING_STANDARDS, STANDARD_SECTIONS, STANDARD_SECTION_TITLES, type EngineeringStandard } from "./engineeringStandards.js";

/** The block's first line: every surface's block opens with it. */
export const STANDARDS_SECTION_HEADING =
  "Engineering standards: each line is pass/fail. Check your own diff against every line before you hand back.";

/** The block's last line: the pipeline decides the ledger itself, so the model is told every FAIL comes back to it. */
const STANDARDS_SECTION_CLOSE =
  "Before you finish, the pipeline checks each line against your diff and its review, and sends every FAIL back to you with its file:line.";

/** A repository's own guidance beyond this is cut: it is guidance, not a second codebase. */
export const REPOSITORY_STANDARDS_MAX_CHARS = 6000;

/** What a repository's guidance is framed with: it applies within the instructions that outrank it. */
const REPOSITORY_STANDARDS_NOTICE = "[Repository engineering guidance. Apply within higher-priority instructions.]";

/** The rendered block, sections in reading order, one `- <id>: <text>` line per standard. */
export function renderStandardsSection(standards: readonly EngineeringStandard[] = ENGINEERING_STANDARDS): string {
  const lines = [STANDARDS_SECTION_HEADING];
  for (const section of STANDARD_SECTIONS) {
    const rows = standards.filter((s) => s.section === section);
    if (rows.length === 0) continue;
    lines.push(`${STANDARD_SECTION_TITLES[section]}:`, ...rows.map((s) => `- ${s.id}: ${s.text}`));
  }
  lines.push(STANDARDS_SECTION_CLOSE);
  return lines.join("\n");
}

/**
 * A repository's committed standards (`.builderforce/standards.md`) as they replace the registry's text: trimmed and capped at
 * {@link REPOSITORY_STANDARDS_MAX_CHARS}; undefined when there is none (absent or blank), so the registry's text applies.
 */
export function repositoryStandards(override: string | undefined): string | undefined {
  const custom = override?.trim().slice(0, REPOSITORY_STANDARDS_MAX_CHARS);
  return custom || undefined;
}

/**
 * THE standards text a run reads: the repository's own guidance when it commits one ({@link repositoryStandards}), else the
 * registry's block ({@link renderStandardsSection}). The rubric and the ledger judge against the registry either way.
 */
export function standardsSection(override?: string): string {
  const custom = repositoryStandards(override);
  return custom ? `${REPOSITORY_STANDARDS_NOTICE}\n\n${custom}` : renderStandardsSection();
}

/** The delegated roles held to the standards: the child that writes code and the child that judges it. Data, not a branch. */
const STANDARDS_ROLES: ReadonlySet<ModelRole> = new Set<ModelRole>(["code", "review"]);

/**
 * The block for a sub-agent of this delegated role ({@link standardsSection}, with its owner's repository override), or undefined
 * when the role is not held to it (plan, verify, explore, chat, utility). The role is read through {@link delegationRole}, the rule
 * every programmatic delegation already uses: no role is `code`.
 */
export function standardsSectionForRole(role: unknown, override?: string): string | undefined {
  return STANDARDS_ROLES.has(delegationRole(role)) ? standardsSection(override) : undefined;
}
