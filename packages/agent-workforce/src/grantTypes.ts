/**
 * The SHAPE of a grant review — plain data, no imports. Kept in its own leaf module so a consumer that only needs the
 * data (the API validating a pre-approved grant set, `grantApproval.ts`) compiles this file and not the whole workforce
 * graph behind `grants.ts`. `grants.ts` re-exports every type here, so nothing else changes its import.
 */

/** Same union as `org.ts`'s `AutonomyMode` (a literal union, so the two are interchangeable). */
export type GrantAutonomy = "advisory" | "supervised" | "autonomous";

export interface AgentGrant {
  id: string;
  role: string;
  lead: boolean;
  executive: boolean;
  tools: string[];
  /** The subset of `tools` that act outside the workforce. */
  externalTools: string[];
  budget: { tokens?: number; usd?: number; steps?: number };
}

export interface ExternalActionGrant {
  tool: string;
  /** The agents that may call it. */
  agents: string[];
  /** Every external action is simulated: it is recorded in the audit trail and nothing leaves. */
  simulated: true;
  /** What the autonomy mode does with a call: `blocked` (advisory), `approval` (a person answers), `allowed`. */
  effect: "blocked" | "approval" | "allowed";
}

export interface SourceGrant {
  id: string;
  connector: string;
  enabled: boolean;
  fixture: boolean;
}

export interface RequestedGrants {
  name: string;
  autonomy: GrantAutonomy;
  agents: AgentGrant[];
  externalActions: ExternalActionGrant[];
  /** Tools that always wait for a person, whatever the mode. */
  alwaysApprove: string[];
  sources: SourceGrant[];
  /** The ids of the ENABLED sources that read a live network host (the host's fetch path, not fixtures): the review marks them. Absent: none. */
  networkSources?: string[];
  /** The most the workforce can spend: its own daily/monthly caps, and what the agents' own limits add up to. */
  ceiling: { usdPerDay?: number; usdPerMonth?: number; agentsUsd?: number; agentsTokens?: number };
}
