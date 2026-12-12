import type { AgentFlowPolicy, BrainPersonaChoice, LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';

/**
 * What a host hands the `/` menu's AGENTS tab beyond the mode and model it already wires: who the viewer is, the
 * agents installed on this machine and the Agent Flow policy. Every field but `signedIn` is optional - the web has no
 * installed agents and keeps no policy, so its tab shows the mode and the coordinator's model only.
 */
export interface PromptOptionsAgents {
  /** Whether the viewer has an account. With the routed product it derives the account state (`useViewerTier`). */
  signedIn: boolean;
  /** Opens the host's sign-in; the signed-out banner shows its button only when given. */
  onSignIn?: () => void;
  /** The agents installed on this machine (Claude Code, Codex, ...). Absent on the web. */
  installed?: readonly LocalAgentOption[];
  /** The Agent Flow policy and its writer. Both present ⇒ the Flow, Roles and Installed-agents sections show. */
  flow?: AgentFlowPolicy;
  onFlowChange?: (policy: AgentFlowPolicy) => void;
  /** The chat's coordinator: the Default Brain, or `local-agent:<id>` (the persona value the host already routes). */
  coordinator?: { value: BrainPersonaChoice; onChange: (choice: BrainPersonaChoice) => void };
  onManage?: () => void;
  onRefresh?: () => void;
}
