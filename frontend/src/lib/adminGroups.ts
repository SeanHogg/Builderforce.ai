/**
 * Platform Admin information architecture — the SINGLE source of truth for how
 * the 19 admin capabilities are grouped into a smaller set of top-level TABS,
 * each with its own inner sub-views.
 *
 * Pure data (no React) so both the shell nav (`navGroups.ts`, which renders the
 * top <ShellIndex> from `ADMIN_GROUP_META`) and the admin page (which renders
 * the inner sub-tab bar + resolves `?tab=`/`?sub=` to a panel) consume the same
 * config and can never drift.
 *
 * URL scheme: `?tab=<group>&sub=<subview>`. The default group (Overview) uses id
 * '' so a bare `/admin` lands on it; each group's first sub uses id '' so
 * `?tab=<group>` (no `&sub=`) lands on that group's default view.
 */

export interface AdminSubMeta {
  /** `?sub=` value; '' is the group's default sub. */
  id: string;
  /** Stable key → i18n label (`admin.sub.<subKey>`) AND the panel registry. Globally unique. */
  subKey: string;
  icon: string;
}

export interface AdminGroupMeta {
  /** `?tab=` value; '' is the default group (Overview). */
  id: string;
  /** i18n key under the `nav` namespace (shared with <ShellIndex>). */
  labelKey: string;
  icon: string;
  subs: AdminSubMeta[];
}

export const ADMIN_GROUP_META: AdminGroupMeta[] = [
  { id: '', labelKey: 'tab.adminOverview', icon: '🩺', subs: [
    { id: '', subKey: 'outcomes', icon: '↗' },
    { id: 'health', subKey: 'health', icon: '🩺' },
    { id: 'operations', subKey: 'operations', icon: '⚙' },
  ] },
  { id: 'users', labelKey: 'tab.adminUsers', icon: '👤', subs: [
    { id: '', subKey: 'directory', icon: '👤' },
    { id: 'security', subKey: 'security', icon: '🔒' },
    { id: 'suspect-accounts', subKey: 'suspectAccounts', icon: '🚩' },
    { id: 'emulation', subKey: 'emulation', icon: '🕵️' },
  ] },
  { id: 'workspaces', labelKey: 'tab.adminWorkspaces', icon: '🏢', subs: [
    { id: '', subKey: 'tenants', icon: '🏢' },
    { id: 'creation-sessions', subKey: 'creationSessions', icon: '✦' },
  ] },
  { id: 'access', labelKey: 'tab.adminAccess', icon: '🔐', subs: [
    { id: '', subKey: 'permissions', icon: '🔐' },
    { id: 'modules', subKey: 'modules', icon: '🧩' },
  ] },
  { id: 'llm', labelKey: 'tab.adminLlm', icon: '📊', subs: [
    { id: '', subKey: 'usage', icon: '📊' },
    // What the spend BOUGHT: the thumbs people pressed, by model and by MCP tool.
    // It sits beside usage because a model that is cheap and disliked is a worse
    // choice than the cost table on its own can ever show.
    { id: 'ratings', subKey: 'llmRatings', icon: '👍' },
    { id: 'traces', subKey: 'traces', icon: '🔎' },
  ] },
  { id: 'content', labelKey: 'tab.adminContent', icon: 'folder', subs: [
    { id: '', subKey: 'personas', icon: '🎭' },
    { id: 'governance', subKey: 'governance', icon: '⚖️' },
  ] },
  { id: 'compliance', labelKey: 'tab.adminCompliance', icon: 'shield', subs: [
    { id: '', subKey: 'legal', icon: '📜' },
    { id: 'privacy', subKey: 'privacy', icon: '🛡' },
  ] },
  { id: 'growth', labelKey: 'tab.adminGrowth', icon: '💳', subs: [
    { id: '', subKey: 'billing', icon: '💳' },
    { id: 'pricing', subKey: 'pricing', icon: '＄' },
    // The Managed AgentHost provisioning queue: the paid add-on's requests and their moves.
    { id: 'managed-agent-hosts', subKey: 'managedAgentHosts', icon: '🖥' },
    { id: 'newsletter', subKey: 'newsletter', icon: '✉️' },
    { id: 'releaseNotes', subKey: 'releaseNotes', icon: '📣' },
    { id: 'broadcasts', subKey: 'broadcasts', icon: '📢' },
    { id: 'visitors', subKey: 'visitors', icon: '🧭' },
    // Insights operations (PRD 33 D17): aggregates, per-workspace switches, audited grants.
    { id: 'insights-ops', subKey: 'insightsOps', icon: '◎' },
    { id: 'salesLeads', subKey: 'salesLeads', icon: '📇' },
    { id: 'sales-commissions', subKey: 'salesCommissions', icon: '％' },
    // Idea to Real proofs (UX-G008): the Wizard-of-Oz queue and the pilot report, signed-in only.
    { id: 'proof-queue', subKey: 'proofQueue', icon: '🧙' },
    { id: 'pilot-report', subKey: 'pilotReport', icon: '🧪' },
    // Who asked for a platform feature that is not built yet (custom domains first, HOST-G016).
    { id: 'feature-demand', subKey: 'featureDemand', icon: '✋' },
  ] },
  { id: 'logs', labelKey: 'tab.adminLogs', icon: '📋', subs: [
    { id: '', subKey: 'errors', icon: '🐞' },
    { id: 'email-deliveries', subKey: 'emailDeliveries', icon: '✉️' },
    { id: 'audit', subKey: 'audit', icon: '📋' },
    { id: 'feedback', subKey: 'feedback', icon: '💬' },
  ] },
  { id: 'developer', labelKey: 'tab.adminDeveloper', icon: '🔑', subs: [
    { id: '', subKey: 'apiKeys', icon: '🔑' },
    { id: 'token', subKey: 'token', icon: '🎟' },
  ] },
];

/**
 * Legacy single-panel `?tab=` id → new {group, sub}. Keeps every pre-consolidation
 * deep link (e.g. `/admin?tab=security`, bookmarks, the old email links) working.
 */
export const LEGACY_ADMIN_TAB: Record<string, { group: string; sub: string; panel?: string }> = {
  health: { group: '', sub: 'health' },
  outcomes: { group: '', sub: '' },
  users: { group: 'users', sub: '' },
  security: { group: 'users', sub: 'security' },
  impsessions: { group: 'users', sub: 'emulation' },
  tenants: { group: 'workspaces', sub: '' },
  creationSessions: { group: 'workspaces', sub: 'creation-sessions' },
  permissions: { group: 'access', sub: '' },
  modules: { group: 'access', sub: 'modules' },
  usage: { group: 'llm', sub: '' },
  traces: { group: 'llm', sub: 'traces' },
  personas: { group: 'content', sub: '' },
  governance: { group: 'content', sub: 'governance' },
  legal: { group: 'compliance', sub: '' },
  privacy: { group: 'compliance', sub: 'privacy' },
  billing: { group: 'growth', sub: '' },
  newsletter: { group: 'growth', sub: 'newsletter' },
  visitorFlow: { group: 'growth', sub: 'visitors' },
  sessions: { group: 'growth', sub: 'visitors', panel: 'issues' },
  errors: { group: 'logs', sub: '' },
  auditlog: { group: 'logs', sub: 'audit' },
  apikeys: { group: 'developer', sub: '' },
  token: { group: 'developer', sub: 'token' },
};

/**
 * A resolved admin address. `panel` is the Insights app's `?panel=` value a
 * legacy address maps to (PRD 33 §4.1: legacy admin URLs alias to the app);
 * Admin ▸ Growth ▸ Visitors carries it on its "Open Insights app" link.
 */
export interface AdminRoute {
  group: AdminGroupMeta;
  sub: AdminSubMeta;
  panel?: string;
}

/**
 * Old inner-sub ids that now live on another group/sub. Applied after the
 * group is found so `?tab=users&sub=sessions` and `?tab=growth&sub=visitorFlow`
 * still land on Visitors.
 */
export const LEGACY_ADMIN_SUB: ReadonlyArray<{ fromGroup: string; fromSub: string; toGroup: string; toSub: string; panel?: string }> = [
  { fromGroup: 'users', fromSub: 'sessions', toGroup: 'growth', toSub: 'visitors', panel: 'issues' },
  { fromGroup: 'growth', fromSub: 'visitorFlow', toGroup: 'growth', toSub: 'visitors' },
  // The scheduled-sweeps page became Operations; keep its bookmarks working.
  { fromGroup: '', fromSub: 'cron', toGroup: '', toSub: 'operations' },
];

/** Resolve `?tab=`/`?sub=` (or a legacy tab id) to a concrete group + sub. */
export function resolveAdminRoute(tabParam: string, subParam: string): AdminRoute {
  let group = ADMIN_GROUP_META.find((g) => g.id === tabParam);
  let subId = subParam;
  let panel: string | undefined;
  if (!group) {
    const legacy = LEGACY_ADMIN_TAB[tabParam];
    if (legacy) {
      group = ADMIN_GROUP_META.find((g) => g.id === legacy.group);
      subId = legacy.sub;
      panel = legacy.panel;
    }
  }
  if (!group) group = ADMIN_GROUP_META[0];
  const fromGroup = group.id;
  const alias = LEGACY_ADMIN_SUB.find((entry) => entry.fromGroup === fromGroup && entry.fromSub === subId);
  if (alias) {
    group = ADMIN_GROUP_META.find((g) => g.id === alias.toGroup) ?? group;
    subId = alias.toSub;
    panel = alias.panel ?? panel;
  }
  const sub = group.subs.find((s) => s.id === subId) ?? group.subs[0];
  return panel ? { group, sub, panel } : { group, sub };
}

/** Canonical href for a group's sub. Default group '' → /admin; default sub '' → no &sub. */
export function adminSubHref(groupId: string, subId: string): string {
  const base = groupId ? `/admin?tab=${groupId}` : '/admin';
  if (!subId) return base;
  return `${base}${groupId ? '&' : '?'}sub=${subId}`;
}
