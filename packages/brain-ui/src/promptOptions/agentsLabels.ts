/** The copy of the `/` menu's AGENTS tab and the composer's Auto Flow chip. Hosts supply their own; English is the default. */
export interface AgentsLabels {
  /** Tab heading. */
  agentsTab: string;
  /** Aria label of the Auto Flow | Manual switch. */
  agentsSwitchAria: string;
  agentsAutoFlow: string;
  agentsManual: string;
  /** One line under the Auto Flow segment. */
  agentsAutoHint: string;
  /** Shown instead when the chat is "Acting as" a specific local agent. */
  agentsActingAsHint: string;
  /** The plan summary rows. */
  agentsCoordinator: string;
  agentsCoordinatorName: string;
  agentsExecutes: string;
  agentsReviews: string;
  /** The reviewer when BuilderForce reviews as an independent clone of itself. */
  agentsReviewClone: string;
  /** What names BuilderForce in the plan and the selects. */
  agentsBuilderForce: string;
  agentsListHeading: string;
  /** Aria label of an agent's toggle; `{name}` is the agent. */
  agentsMayTakePart: string;
  agentsReady: string;
  /** An agent that cannot run and gave no reason. */
  agentsUnavailable: string;
  agentsNoAgents: string;
  /** Manual: the two selects. */
  agentsExecutesChanges: string;
  agentsReviewsChanges: string;
  /** Manual: heading of the agents that cannot run, each beside its reason. */
  agentsNotAvailable: string;
  agentsManage: string;
  /** The composer chip: `{count}` agents take part. */
  agentsChipAuto: string;
  agentsChipAutoOne: string;
  /** Auto Flow with no other agent ready. */
  agentsChipAutoNone: string;
  /** The composer chip: `{executor}` → `{reviewer}`. */
  agentsChipManual: string;
  /** Manual with BuilderForce reviewing as a clone: `{executor}` only. */
  agentsChipManualSolo: string;
}

export const DEFAULT_AGENTS_LABELS: AgentsLabels = {
  agentsTab: 'Agents',
  agentsSwitchAria: 'How agents work together',
  agentsAutoFlow: 'Auto Flow',
  agentsManual: 'Manual',
  agentsAutoHint: 'BuilderForce coordinates, picks who makes the changes and who reviews them from the agents ready on this machine.',
  agentsActingAsHint: 'Auto Flow applies only to the Default Brain. This chat is acting as a local agent.',
  agentsCoordinator: 'Coordinator',
  agentsCoordinatorName: 'BuilderForce (Default Brain)',
  agentsExecutes: 'Executes',
  agentsReviews: 'Reviews',
  agentsReviewClone: 'Independent BuilderForce review',
  agentsBuilderForce: 'BuilderForce',
  agentsListHeading: 'Local agents',
  agentsMayTakePart: '{name} may take part',
  agentsReady: 'Ready',
  agentsUnavailable: 'Not available',
  agentsNoAgents: 'No local agents found',
  agentsExecutesChanges: 'Executes changes',
  agentsReviewsChanges: 'Reviews changes',
  agentsNotAvailable: 'Not available',
  agentsManage: 'Manage',
  agentsChipAuto: 'Auto Flow · {count} agents',
  agentsChipAutoOne: 'Auto Flow · 1 agent',
  agentsChipAutoNone: 'Auto Flow',
  agentsChipManual: 'Manual · {executor} → {reviewer}',
  agentsChipManualSolo: 'Manual · {executor}',
};
