/** The copy of the `/` menu's AGENTS tab and the composer's Flow chip. Hosts supply their own; English is the default. */
export interface AgentsLabels {
  /** Tab heading, and the heading over the agent list. */
  agentsTab: string;
  /** Aria label of the Auto Flow | Manual switch. */
  agentsSwitchAria: string;
  agentsAutoFlow: string;
  agentsManual: string;
  /** Tooltip of the Auto Flow segment. */
  agentsAutoHint: string;
  /** Tooltip of the Manual segment. */
  agentsManualHint: string;
  /** What names BuilderForce in its row and on the chip. */
  agentsBuilderForce: string;
  /** Column captions: who answers the chat, and who BuilderForce may hand work to. */
  agentsLeads: string;
  agentsHelps: string;
  /** Column captions (Manual), and the role names in a row's sentence. */
  agentsExecutes: string;
  agentsReviews: string;
  /** Accessible names of a row's controls; `{name}` is the agent. */
  agentsLeadsAria: string;
  agentsHelpsAria: string;
  agentsExecutesAria: string;
  agentsReviewsAria: string;
  /** BuilderForce leads and holds no role. */
  agentsPlans: string;
  /** Chat mode: the leader's row. */
  agentsAnswers: string;
  /** BuilderForce holds both roles. */
  agentsWholeTurn: string;
  /** An installed agent leads: it runs the turn by itself. */
  agentsWholeTurnOwn: string;
  /** A row that holds one role: `{role}` and what it runs on, `{source}`. */
  agentsRoleOn: string;
  /** What an installed agent runs on. */
  agentsOwnSubscription: string;
  /** What an app-team agent (web) is. */
  agentsAppTeam: string;
  /** A BuilderForce role with no model (signed out, nothing local). */
  agentsNoModel: string;
  /** The model lines under the BuilderForce row: what it leads with, and what each Manual role it holds runs on. */
  agentsModel: string;
  agentsExecutesWith: string;
  agentsReviewsWith: string;
  /** BuilderForce's row while another agent leads. */
  agentsReady: string;
  /** An agent that cannot run and gave no reason. */
  agentsUnavailable: string;
  /** The fold over the agents that cannot run; `{count}` is how many. */
  agentsNotInstalledCount: string;
  /** Under the list while an installed agent leads; `{name}` is that agent. */
  agentsRunsAlone: string;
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
  /** Signed out: the ways to get a model without an account. */
  addApiKey: string;
  useKimiLogin: string;
  useLocalModel: string;
  useInstalledAgent: string;
  /** Signed out: what the model list holds. */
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
  agentsSwitchAria: 'How agents work together',
  agentsAutoFlow: 'Auto Flow',
  agentsManual: 'Manual',
  agentsAutoHint: 'BuilderForce coordinates and picks who makes the changes and who reviews them.',
  agentsManualHint: 'You pick who makes the changes and who reviews them.',
  agentsBuilderForce: 'BuilderForce',
  agentsLeads: 'Leads',
  agentsHelps: 'Helps',
  agentsExecutes: 'Executes',
  agentsReviews: 'Reviews',
  agentsLeadsAria: '{name} leads',
  agentsHelpsAria: '{name} helps',
  agentsExecutesAria: '{name} executes',
  agentsReviewsAria: '{name} reviews',
  agentsPlans: 'Plans and hands out the work',
  agentsAnswers: 'Answers the chat',
  agentsWholeTurn: 'Does the whole turn',
  agentsWholeTurnOwn: 'Does the whole turn on its own subscription',
  agentsRoleOn: '{role}, {source}',
  agentsOwnSubscription: 'own subscription',
  agentsAppTeam: 'your app team',
  agentsNoModel: 'no model',
  agentsModel: 'Model',
  agentsExecutesWith: 'Executes with',
  agentsReviewsWith: 'Reviews with',
  agentsReady: 'Ready',
  agentsUnavailable: 'Not installed',
  agentsNotInstalledCount: '{count} not installed',
  agentsRunsAlone: '{name} runs this chat by itself. Choose BuilderForce to share the work between agents.',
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
