import type { AgentFlowPolicy, BrainPersonaChoice, LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';

/**
 * What a host hands the `/` menu's AGENTS tab beyond the mode and model it already wires: who the viewer is, the
 * agents it can work with and the Agent Flow policy. Every field but `signedIn` is optional; with none of them the list
 * is the BuilderForce row and its model.
 */
export interface PromptOptionsAgents {
  /** Whether the viewer has an account. With the routed product it derives the account state (`useViewerTier`). */
  signedIn: boolean;
  /** Opens the host's sign-in; the signed-out banner shows its button only when given. */
  onSignIn?: () => void;
  /** The agents installed on this machine (Claude Code, Codex, ...), or on the web the app's team. */
  installed?: readonly LocalAgentOption[];
  /** The Agent Flow policy and its writer: pass both only where this surface's turns really run the flow. */
  flow?: AgentFlowPolicy;
  onFlowChange?: (policy: AgentFlowPolicy) => void;
  /**
   * Who leads the chat: the Default Brain, or `local-agent:<id>` (the persona value the host already routes). Present where
   * installed agents can lead (the editor); absent, there is nobody else to lead and `installed` is the app's team.
   */
  coordinator?: { value: BrainPersonaChoice; onChange: (choice: BrainPersonaChoice) => void };
  onManage?: () => void;
  onRefresh?: () => void;
}
