import type { AgentFlowPolicy, BrainPersonaChoice, LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';

export interface SessionAgentChoice {
  /** The agent's own id: what it is assigned by, and what its colour is decided from. */
  ref: string;
  name: string;
  /** What the row calls it when another agent has its name too; its mark keeps the name. */
  label?: string;
  /** The area it works for, in the person's language. */
  detail?: string;
}

/** The agents of the open session, for a host whose sessions agents can have a job in. The host words the titles: they name the session. */
export interface PromptOptionsSessionAgents {
  assignedTitle: string;
  assignTitle: string;
  assigned: readonly SessionAgentChoice[];
  /** Everyone without a job in the session yet. */
  others: readonly SessionAgentChoice[];
  /** Why none can be given one now, in the person's language: the rows are shown, disabled. */
  unavailableReason?: string;
  /** Opens an assigned agent where its work is shown; its row is inert without it. */
  onOpen?: (ref: string) => void;
  onAssign: (ref: string) => void;
}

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
  /** Who has a job in the open session, and who can be given one. */
  sessionAgents?: PromptOptionsSessionAgents;
  onManage?: () => void;
  onRefresh?: () => void;
}
