/** The copy of the `/` menu's AGENTS tab and the composer's Flow chip. Hosts supply their own; English is the default. */
export interface AgentsLabels {
  /** Tab heading. */
  agentsTab: string;
  /** Section heading over the Auto Flow | Manual switch. */
  agentsFlow: string;
  /** Aria label of the Auto Flow | Manual switch. */
  agentsSwitchAria: string;
  agentsAutoFlow: string;
  agentsManual: string;
  /** One line under the Auto Flow segment. */
  agentsAutoHint: string;
  /** One line under the Manual segment. */
  agentsManualHint: string;
  /** Section heading: who the chat is answered / coordinated by. */
  agentsCoordinator: string;
  /** Heads the installed agents a chat can be coordinated by. */
  agentsOrAgent: string;
  /** What names BuilderForce in the plan, the coordinator row and the selects. */
  agentsBuilderForce: string;
  /** Beside a coordinator agent: it brings its own model, so there is no model list. `{name}` is the agent. */
  agentsUsesOwnModel: string;
  /** Roles section heading, Auto Flow (the coordinator picks) and Manual (the person picks). */
  agentsRolesAuto: string;
  agentsRolesManual: string;
  agentsExecutes: string;
  agentsReviews: string;
  /** The reviewer when BuilderForce reviews as an independent clone of itself. */
  agentsReviewClone: string;
  /** Shown in Chat mode, where nobody executes or reviews. */
  agentsRolesChatNote: string;
  /** Auto Flow plan: a role an installed agent holds runs on its own subscription. */
  agentsOwnSubscription: string;
  /** Auto Flow plan: a BuilderForce role with no model (signed out, nothing local). */
  agentsNoModel: string;
  /** Manual: the two selects. */
  agentsExecutesChanges: string;
  agentsReviewsChanges: string;
  /** Manual: aria of a BuilderForce role's model select; `{role}` is the role's name. */
  agentsRoleModel: string;
  /** Manual: option meaning the routed pool. */
  agentsPoolDefault: string;
  /** Installed agents section. */
  agentsInstalled: string;
  /** Aria label of an agent's toggle; `{name}` is the agent. */
  agentsMayTakePart: string;
  agentsReady: string;
  /** An agent that cannot run and gave no reason. */
  agentsUnavailable: string;
  agentsNoAgents: string;
  agentsManage: string;
  agentsRefresh: string;
  /** Signed-out banner and its action. */
  agentsNotSignedIn: string;
  agentsSignIn: string;
  /** Why Memory cannot be used signed out. */
  agentsNeedsAccount: string;
  /** Model list group headings. */
  agentsGroupBuilderforce: string;
  agentsGroupDevice: string;
  agentsGroupLogins: string;
  agentsGroupAccounts: string;
  agentsGroupWorkspace: string;
  /** The locked row a free viewer sees where the pool catalogue would be, and its badge. */
  agentsPinPool: string;
  agentsProBadge: string;
  /** What Builderforce Free does instead of a pin. */
  agentsFreeHint: string;
  /** Signed out: what the model list holds. */
  addApiKey: string;
  useKimiLogin: string;
  useLocalModel: string;
  useInstalledAgent: string;
  agentsSignedOutHint: string;
  /** The composer chip: `{model}` is what BuilderForce runs on. */
  agentsChipAuto: string;
  /** Auto Flow with nothing to name. */
  agentsChipAutoNone: string;
  /** The composer chip: `{executor}` → `{reviewer}`. */
  agentsChipManual: string;
  /** Manual with BuilderForce reviewing as a clone: `{executor}` only. */
  agentsChipManualSolo: string;
}

export const DEFAULT_AGENTS_LABELS: AgentsLabels = {
  agentsTab: 'Agents',
  agentsFlow: 'Flow',
  agentsSwitchAria: 'How agents work together',
  agentsAutoFlow: 'Auto Flow',
  agentsManual: 'Manual',
  agentsAutoHint: 'BuilderForce coordinates and picks who makes the changes and who reviews them.',
  agentsManualHint: 'You pick who makes the changes and who reviews them.',
  agentsCoordinator: 'Coordinator',
  agentsOrAgent: 'Or an installed agent coordinates',
  agentsBuilderForce: 'BuilderForce',
  agentsUsesOwnModel: "Uses {name}'s own model",
  agentsRolesAuto: 'Roles · picked by the coordinator',
  agentsRolesManual: 'Roles',
  agentsExecutes: 'Executes',
  agentsReviews: 'Reviews',
  agentsReviewClone: 'Independent BuilderForce review',  agentsRolesChatNote: 'Chat answers only, so nobody executes or reviews. Picking an installed agent here sends the chat to that agent.',
  agentsOwnSubscription: 'its own subscription',
  agentsNoModel: 'no model',
  agentsExecutesChanges: 'Executes changes',
  agentsReviewsChanges: 'Reviews changes',
  agentsRoleModel: 'Model for {role}',
  agentsPoolDefault: 'Routed pool',
  agentsInstalled: 'Installed agents · may take part',
  agentsMayTakePart: '{name} may take part',
  agentsReady: 'Ready',
  agentsUnavailable: 'Not installed',
  agentsNoAgents: 'No installed agents found',
  agentsManage: 'Manage local agents…',
  agentsRefresh: 'Re-detect agents',
  agentsNotSignedIn: 'Not signed in. Builderforce Free and PRO need an account.',
  agentsSignIn: 'Sign in',
  agentsNeedsAccount: 'Needs an account',
  agentsGroupBuilderforce: 'Builderforce',
  agentsGroupDevice: 'This device',
  agentsGroupLogins: 'Your own logins',
  agentsGroupAccounts: 'Connected accounts',
  agentsGroupWorkspace: 'Workspace models',
  agentsPinPool: 'Pin a pool model',
  agentsProBadge: 'PRO',
  agentsFreeHint: 'Builderforce Free picks a pool model each turn and fails over inside the pool. You cannot pin a pool model. Connecting a provider account lets you pin its models.',
  addApiKey: 'Add an API key',
  useKimiLogin: 'Use Kimi Code login',
  useLocalModel: 'Use a local model',
  useInstalledAgent: 'Use an installed agent',
  agentsSignedOutHint: 'Signed out, BuilderForce runs on your own logins and models on this device.',
  agentsChipAuto: 'Auto Flow · {model}',
  agentsChipAutoNone: 'Auto Flow',
  agentsChipManual: 'Manual · {executor} → {reviewer}',
  agentsChipManualSolo: 'Manual · {executor}',
};
