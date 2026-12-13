/**
 * Model roles — WHAT KIND OF CALL this is, so routing can pick a model suited to the
 * work instead of one global provider order for every call.
 *
 * A closed set of CALL-PURPOSE tags, orthogonal to the arc stage (idea/make/run/
 * measure/reach) a canvas session reports: a role changes within a single run — a
 * coding agent that delegates a read-only investigation is still one "make"-stage
 * session, but the delegated call is `explore`, not `code`.
 *
 * Lives in this zero-dependency package because every surface that declares
 * `spawn_agent` (the cloud engine, the extension host) needs the SAME vocabulary. The
 * api adds the objective each role implies on top (`api/src/application/llm/modelRoles.ts`).
 */

export type ModelRole = "plan" | "code" | "review" | "verify" | "explore" | "chat" | "utility";

export const MODEL_ROLES: readonly ModelRole[] = ["plan", "code", "review", "verify", "explore", "chat", "utility"];

/** One line per role, shown to the delegating MODEL in the `spawn_agent` schema so it
 *  picks deliberately rather than defaulting to whatever it is running as. */
export const MODEL_ROLE_DESCRIPTIONS: Readonly<Record<ModelRole, string>> = {
  plan: "Deciding — choosing an approach, breaking work down, sequencing it. Produces a decision, not code.",
  code: "Writing or editing code or files. Only when the child must CHANGE something; reading and reporting is never code.",
  review: "Judging — auditing, comparing, aligning or reconciling one thing against another (tickets vs roadmap, a diff vs its spec, a plan vs the code) and saying what is wrong or missing.",
  verify: "Mechanical checks — building, compiling, running tests and reading their output. Use verify when passing checks complete the task without edits. Delegate a repair separately if a check fails.",
  explore: "Locating and summarising — finding where something lives, bulk-reading pages or files and reporting what is there, without judging it.",
  chat: "A conversational answer with no task-shaped work behind it.",
  utility: "Small, mechanical, low-stakes work — formatting, extraction, a lookup.",
};

/** The corrective an owner's model is handed when a delegation names no (or no known) role. */
export const MISSING_ROLE_ERROR =
  `role is required — say what kind of work the child does so it is routed to a model suited to it: ${MODEL_ROLES.join(" | ")}. ` +
  "Auditing, comparing or aligning is review; locating or bulk-reading and summarising is explore; deciding is plan; code is only for a child that must change files.";

/**
 * What each role is FOR, as a number routing can use: +1 pulls toward the strongest model,
 * -1 toward the cheapest, 0 leaves the tenant's own order alone. PLANNING and REVIEW are
 * judged by the strongest models on offer; CODE is quality-first too, but WHICH model leads
 * a quality-first role is the role's model ladder (`@builderforce/model-catalog`
 * `roleLadders.ts` — the best coder per cost, Sonnet before Opus), not the price tier;
 * building, compiling and running tests (verify) and reading (explore, utility) lead with
 * the cheapest capable model; chat keeps the tenant's order. Here, beside the vocabulary,
 * so the gateway's ordering (`@builderforce/model-router`) and a host choosing a child's
 * model read ONE table.
 */
export const MODEL_ROLE_OBJECTIVE: Readonly<Record<ModelRole, number>> = {
  plan: 1,
  review: 1,
  code: 1,
  chat: 0,
  verify: -1,
  explore: -1,
  utility: -1,
};

/**
 * Does this role lead with the cheaper models? A delegation of that role must not inherit
 * its owner's model as a hint: a verify child handed the coder's model builds and runs
 * tests on the most expensive tier, which is the cost the role exists to avoid.
 */
export function roleLeansCheap(role: unknown): boolean {
  return isModelRole(role) && MODEL_ROLE_OBJECTIVE[role] < 0;
}

const ROLE_SET = new Set<string>(MODEL_ROLES);

export function isModelRole(value: unknown): value is ModelRole {
  return typeof value === "string" && ROLE_SET.has(value);
}

/**
 * The role a delegation's turns are routed as. A model that named one gets it;
 * otherwise `code` — a child is a clone of its owner and does the slice end to end.
 * For PROGRAMMATIC delegations (a planner's hand-off) and readers of a recorded role.
 * A MODEL's delegation goes through {@link requiredDelegationRole}: a silent `code`
 * default sent read-and-report children to cheap coders (VS Code chat #273).
 */
export function delegationRole(raw: unknown): ModelRole {
  return isModelRole(raw) ? raw : "code";
}

/**
 * The role a model-authored delegation named, or null when it named none (or an unknown
 * one) — the spawn tools then refuse with {@link MISSING_ROLE_ERROR}. ONE rule for
 * `spawn_agent` and `spawn_agents` on every surface.
 */
export function requiredDelegationRole(raw: unknown): ModelRole | null {
  const role = typeof raw === "string" ? raw.trim().toLowerCase() : raw;
  return isModelRole(role) ? role : null;
}

/**
 * The DELIVERY role (the board's role key) a named agent must hold to take a delegated
 * slice of this kind. A code slice runs as a Developer; a review or verify slice as QA. The other
 * call purposes (planning, reading, chat) are open to any teammate.
 *
 * WHY: `as_agent` used to accept any agent for any slice, so a run could hand a code
 * change to the workspace's Product Manager. The work then reads as hers in the chat and
 * on the ticket, which is the role-blind assignment the board's role capability exists to
 * prevent. One table, read by every surface that backs `spawn_agent { as_agent }`.
 */
export const DELEGATION_DELIVERY_ROLES: Readonly<Partial<Record<ModelRole, string>>> = {
  code: "developer",
  review: "qa-tester",
  verify: "qa-tester",
};

/**
 * The roles whose slice may CHANGE files. A delegate running any other role (plan, review, verify, explore, chat) is
 * read-only: a host that can gate an agent's edits refuses them. `code` changes files by definition; `utility` covers
 * formatting. One table, read by every surface that runs a delegated slice on an external agent.
 */
export const DELEGATION_EDITING_ROLES: ReadonlySet<ModelRole> = new Set<ModelRole>(["code", "utility"]);

/** Whether a delegated slice of this role may change files ({@link DELEGATION_EDITING_ROLES}); an unknown role may not. */
export function roleMayEdit(role: unknown): boolean {
  return isModelRole(role) && DELEGATION_EDITING_ROLES.has(role);
}

/**
 * The roles whose slice REVIEWS another's work (review, verify). A review is asked AFTER the writer it reviews, and fills the Agent
 * Flow's reviewer role. One table: the kernel's spawn ordering and the Agent Flow's role mapping both read it.
 */
export const DELEGATION_REVIEW_ROLES: ReadonlySet<ModelRole> = new Set<ModelRole>(["review", "verify"]);

/** Whether a delegated slice of this role reviews another's work ({@link DELEGATION_REVIEW_ROLES}); an unknown role does not. */
export function isReviewRole(role: unknown): boolean {
  return isModelRole(role) && DELEGATION_REVIEW_ROLES.has(role);
}

/** One agent as the persona check sees it: its name and the role keys it can act as.
 *  `roleKeys` absent ⇒ the host cannot tell, and the check does not filter. */
export interface DelegationPersonaRoles {
  name: string;
  roleKeys?: readonly string[];
}

/**
 * The on-demand teammate a slice runs as when no named agent holds its delivery role. A
 * Developer for a code slice, a QA Tester for a review or verify slice — the role, not a person, so
 * the work is never attributed to an agent who did not do it.
 */
export const DELEGATION_ROLE_PERSONAS: Readonly<Record<string, { name: string; brief: string }>> = {
  developer: {
    name: "Developer",
    brief: "Developer — implements the slice it is handed: reads the code it touches, makes the change within its scope, follows the repository's existing patterns, and reports exactly which files it changed and what is left.",
  },
  "qa-tester": {
    name: "QA Tester",
    brief: "QA Tester — verifies the slice it is handed: exercises the change against its acceptance criteria, reports what passed and what failed with the evidence, and never fixes what it is testing.",
  },
};

/**
 * Who a delegated slice runs as. The named agent when it holds the slice's delivery role
 * (or the host cannot tell); otherwise an ON-DEMAND role persona, with a note saying why.
 *
 * WHY NOT REFUSE: refusing a mismatched `as_agent` stopped the work outright. VS Code chat
 * #134 handed a code slice to "John Coder" (no `developer` role key), the whole fan-out was
 * refused, no Developer existed to retry with, and nothing ran. The rule this protects is
 * attribution — a code change must never read as a Product Manager's — and an on-demand
 * Developer keeps it: the slice runs as the role and is NOT attributed to the named agent.
 * ONE rule, read by the editor's children and the cloud's.
 */
export type DelegationStaffing =
  | { kind: "as-agent" }
  | { kind: "on-demand"; persona: { name: string; brief: string }; note: string };

export function staffDelegation(agent: DelegationPersonaRoles, role: ModelRole): DelegationStaffing {
  const needed = DELEGATION_DELIVERY_ROLES[role];
  if (!needed || !agent.roleKeys || agent.roleKeys.includes(needed)) return { kind: "as-agent" };
  const persona = DELEGATION_ROLE_PERSONAS[needed] ?? { name: needed, brief: needed };
  const holds = agent.roleKeys.length ? agent.roleKeys.join(", ") : "no delivery role";
  return {
    kind: "on-demand",
    persona,
    note: `${agent.name} holds ${holds}, not ${needed}, so this ${role} slice ran as an on-demand ${persona.name} sub-agent and is not attributed to ${agent.name}. To staff it as a teammate, give that agent the ${needed} role or create one with builtin_cloud_agents_create (roleKeys: ["${needed}"]).`,
  };
}
