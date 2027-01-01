/**
 * THE destination registry (PRD 21 §11.2).
 *
 * One list of every place in the app you can go, placed by two facts each row
 * carries: its **owner** (`seat` — which decides the footer roster and the row's
 * colour) and its **stage** (`stage` — which decides the left panel's grouping,
 * Idea → Make → Run). Everything downstream is a projection of this array: the
 * left panel groups by stage, the ⌘K palette flattens it (`destinations/registry`),
 * the panel takes its crumb from it, and the public header and the features page
 * render the reference rows from it.
 *
 * It replaced a genuine mess. Before this, `BURNRATE_DOMAINS` was a SECOND
 * navigation list living in `burnrateCatalog.ts` whose rows pointed at marketing
 * pages, so the authenticated rail rendered nine C-suite domains that navigated
 * OUT of the product; the kernel's `DOMAINS` was a third; and the footer roster
 * a fourth. The CFO existed four times under four names. The rule that stops it
 * returning is `scripts/check-destinations.mjs`: exactly one array in the repo
 * may declare a navigable destination's label, icon and href, and it is this one.
 *
 * The menu a person sees is a PROJECTION of this list: `navPlaces.ts` puts every
 * row and tab below into one place of one area, the rail lists the places, and
 * the shared <ShellIndex> draws the open place's sections and views.
 * Two tab flavors:
 *   - kind:'route'  — each tab is its own route (e.g. /insights/dora). The tab
 *                     bar links between routes; each page renders its own body.
 *   - kind:'query'  — one page with a `?tab=` param (e.g. /projects?tab=pm). The
 *                     tab bar links with ?tab=; the page reads the param to pick
 *                     its body. Such pages drop their in-page tab bar (the shell
 *                     bar owns it).
 */

import { CANVAS_ROUTE, isCanvasRoute } from '@/lib/canvas/canvasHost';
import { isNavItemActive } from './nav';
import { ADMIN_GROUP_META } from './adminGroups';
import type { SeatOrPlatform } from './seats';

/**
 * Where a destination sits in the arc — the operator's sentence ("one canvas,
 * idea to real") made into an information architecture. This is what the left
 * panel groups by, and it answers *where am I in the journey*, which is the only
 * question a first-time visitor can actually ask.
 *
 * `reference` is the odd one out and deliberately so: those rows are the public
 * explainer surfaces (`/soc2`, `/integrations`, the domain pages). They are NOT
 * left-panel rows — they appear in the marketing header and on `/features`, and
 * when a signed-in person opens one it mounts as a panel over the board rather
 * than throwing them out of their session (§11.4.5).
 *
 * REACH is the arc's last productive step: "put it in front of people, and grow
 * the business off the back of it". It absorbed the former `expand` stage, which
 * held exactly one idea — the sales programme — behind a sixth heading. A stage
 * heading with one row under it is not an information architecture, it is a
 * label; and an entrepreneur reading the rail top to bottom has to be able to say
 * the arc back in five words. Selling what you made and being found for it are
 * the same act at different volumes, so they are one stage.
 * (`reach` was renamed from `market` — it collided with the unrelated Marketplace
 * commerce surface. `growth` was considered next but collided with the existing
 * CMO destination at `/growth`, so `reach` won.)
 */
export const ARC_STAGES = ['idea', 'make', 'run', 'measure', 'reach'] as const;
export type ArcStage = (typeof ARC_STAGES)[number];

/** The arc plus `admin`, which groups settings rows and is not a stage of the work. */
export const STAGES = [...ARC_STAGES, 'admin'] as const;
export type Stage = (typeof STAGES)[number];

/**
 * Progressive disclosure (§11.4.4) is still the rule — a row is ALWAYS LISTED
 * and a dim row is an invitation — but the RUNG LADDER that used to express it
 * here is gone, and the row no longer declares one.
 *
 * It was a second, parallel answer to "may this visitor open this?", and guest
 * preview had already given the first one: a signed-out visitor gets the real
 * surface on every app route that is not operator tooling. The two disagreed
 * wherever it was most visible — a guest reading `/incidents` over the sample
 * workspace saw a padlock on the very row they were standing on, and eight more
 * beside it. Reachability is now asked once, of `destinationReachable`, which
 * asks the routing that actually renders the page. See its doc comment.
 */

/** Count-badge key for the Projects tab (published by the Projects page, read by
 *  <ShellIndex>). Lives here so the config + publisher share one constant. */
export const PROJECTS_COUNT_KEY = 'projects';

export interface NavTab {
  /** For kind:'query' this is the `?tab=` value (default tab uses '' / omitted). */
  id: string;
  /** i18n key under the `nav` namespace. */
  labelKey: string;
  icon: string;
  /** Extra path prefixes that also activate this tab (a query tab: paths of its group with no `?tab=`). */
  activePaths?: string[];
  /** Hidden from non-owners (e.g. API keys). */
  ownerOnly?: boolean;
  /** When set, the tab shows a count badge from the navCounts store under this key. */
  countKey?: string;
}

export interface NavGroup {
  id: string;
  /** i18n key under `nav`. */
  labelKey: string;
  icon: string;
  /** The primary-destination hyperlink (the grouping itself). */
  href: string;
  /** Path prefixes that belong to this group (drives sidebar-active + tab-bar). */
  match: string[];
  /**
   * PRD 20 §3 owner. Decides the footer chip this row corresponds to, and the
   * row's colour via `seatHue()`. `'platform'` means nobody sits behind it —
   * panel only, per PRD 21 §4, and no footer chip.
   */
  seat: SeatOrPlatform;
  /** Where in Idea → Make → Run this sits: the stage of the place that holds it (`navPlaces.ts`), held equal by test. */
  stage: Stage;
  /** 'route' tabs link to distinct paths; 'query' tabs are ?tab= on `basePath`. */
  tabKind?: 'route' | 'query';
  /** Base path for kind:'query' tab hrefs. */
  basePath?: string;
  tabs?: NavTab[];
  /** Only shown to superadmins (Platform Admin). */
  superadminOnly?: boolean;
  /**
   * Kept OUT of the left rail, while staying a first-class destination
   * everywhere else — the ⌘K palette, the shell panel's crumb and tab bar, the
   * Brain's `show_panel`, and `findActiveGroup`'s route resolution all still see
   * it.
   *
   * It is not "hidden". Settings and Platform Admin are reached from the account
   * menu in the top-right corner, which is where every product this one is
   * compared to puts them, and where a person looks for their own account
   * without being taught. Listing them a second time down the rail gave the arc
   * (Idea → Make → Run → Measure → Reach) a sixth heading that is not a stage of
   * anything — the rail says where you are in the work, and your own account is
   * not a step in the work.
   */
  railHidden?: boolean;
}

export const NAV_GROUPS: NavGroup[] = [
  // ── IDEA ─────────────────────────────────────────────────────────────────
  // Every creation mode lives in Canvas. Middleware redirects legacy entry URLs.
  { id: 'create', labelKey: 'group.create', icon: '✦', href: CANVAS_ROUTE, match: [CANVAS_ROUTE, '/brainstorm', '/workflows', '/challenges', '/realize'], seat: 'Brain', stage: 'idea' },
  // `challenges` is NOT a row. A challenge is something the CANVAS DOES — paste a
  // brief, get a working system — and a capability of a destination does not get
  // a door beside it. `/challenges` is still a route and the canvas still opens
  // it; what is gone is the menu item that made it look like a separate place.
  // `/realize` (choose what REAL means — a demo video, a demand test, a phone
  // line, the whole system) is the same class of thing and gets no row either,
  // but both are in `match` so the IDEA row stays lit while you are on them
  // rather than leaving the shell with nothing selected.
  // ── MAKE ─────────────────────────────────────────────────────────────────
  {
    id: 'projects', labelKey: 'group.projects', icon: '▦', href: '/projects',
    seat: 'Manager', stage: 'make',
    match: ['/projects', '/tasks', '/pmo', '/ceremonies', '/kanban-templates'],
    tabKind: 'query', basePath: '/projects',
    tabs: [
      { id: '', labelKey: 'tab.projects', icon: '▦', countKey: PROJECTS_COUNT_KEY },
      { id: 'tasks', labelKey: 'tab.tasks', icon: '✓' },
      { id: 'manager', labelKey: 'tab.manager', icon: 'compass' },
      { id: 'pm', labelKey: 'tab.planning', icon: '🗺' },
      { id: 'portfolio', labelKey: 'tab.portfolio', icon: '📊' },
      { id: 'ceremonies', labelKey: 'tab.ceremonies', icon: 'calendar' },
      { id: 'templates', labelKey: 'tab.templates', icon: 'template' },
      // Pre-sales: respond to an RFQ/RFP with a co-branded proposal grounded on the
      // portfolio + a fresh diagnostics scan (capability roster + P&L + plan).
      { id: 'rfp', labelKey: 'tab.rfp', icon: '📄' },
    ],
  },
  {
    // "Talent / Workforce": people + agents (Workforce) AND the roster of roles and
    // external hires (Talent) share one destination. The Talent tab is the relocated
    // /hires surface; the Roles tab is the workspace role roster with assignment.
    // Live video/audio collaboration (Meetings) is a tab here too — schedule + join
    // standups, planning, retros, ad-hoc and direct calls; connect Google/Microsoft
    // calendars. `/meetings` redirects into ?tab=meetings.
    id: 'workforce', labelKey: 'group.workforce', icon: '👥', href: '/workforce',
    seat: 'Manager', stage: 'make',
    match: ['/workforce', '/hires', '/meetings', '/agent-ops', '/cofounder'],
    tabKind: 'query', basePath: '/workforce',
    tabs: [
      { id: '', labelKey: 'tab.workforce', icon: '👥' },
      { id: 'roles', labelKey: 'tab.roles', icon: '🎭' },
      { id: 'teams', labelKey: 'tab.teams', icon: 'flag' },
      { id: 'meetings', labelKey: 'tab.meetings', icon: '📹' },
      { id: 'calendar', labelKey: 'tab.calendar', icon: '📅' },
      { id: 'talent', labelKey: 'tab.talent', icon: '🤝' },
      // Recognition: points earned across the workspace, badges held, what they
      // buy, and how to earn more. A TAB rather than a destination — it answers the
      // question this destination already asks (who is on this team, and what have
      // they done) rather than being a place of its own.
      { id: 'rewards', labelKey: 'tab.rewards', icon: 'sparkles' },
      // Finding a CO-FOUNDER, not a hire. It is a tab of Workforce rather than a
      // row of its own because it is the same question this destination already
      // answers — who is on this team — asked about the one seat that has to be
      // filled before there is a team. It is deliberately NOT a Talent sub-view:
      // a co-founder has no requisition, no offer and no salary, and filing one
      // under hiring would put a peer into a funnel that ends in employment.
      { id: 'cofounder', labelKey: 'tab.cofounder', icon: '🧬', activePaths: ['/cofounder'] },
      { id: 'performance', labelKey: 'tab.performance', icon: '📊' },
      { id: 'plan', labelKey: 'tab.plan', icon: '🧮', activePaths: ['/workforce/plan'] },
      { id: 'chats', labelKey: 'tab.chats', icon: '💬' },
      { id: 'approvals', labelKey: 'tab.approvals', icon: '✅' },
      { id: 'qa', labelKey: 'tab.qa', icon: 'check-square' },
      { id: 'coordination', labelKey: 'tab.coordination', icon: '🔗' },
      { id: 'memory', labelKey: 'tab.memory', icon: '🧠' },
      { id: 'rehearsal', labelKey: 'tab.rehearsal', icon: '🎬' },
    ],
  },
  {
    id: 'insights', labelKey: 'group.insights', icon: '📈', href: '/insights',
    seat: 'platform', stage: 'measure',
    // Surveys, custom Dashboards and DevFinOps are analytics/measurement surfaces,
    // so they live here as lenses of Insights rather than as their own top-level
    // sidebar items (keeping the "few primary destinations" rule above intact).
    match: ['/insights', '/alerts', '/surveys', '/dashboards', '/finops', '/import'],
    tabKind: 'route',
    tabs: [
      // The widgets the user PINNED from anywhere in the app, and named for that:
      // "Home" named three different pages. Every other tab is itself a dashboard
      // whose cards can be pinned here.
      { id: '/insights', labelKey: 'tab.pinned', icon: 'pin' },
      // One combined entry point for the AI reports (AI Impact, AI Effectiveness
      // and Recommendations) — each is now a drillable section of /insights/ai,
      // not its own tab, trimming the over-long tab bar. activePaths keeps the AI
      // tab highlighted on the retired routes while they redirect in.
      { id: '/insights/ai', labelKey: 'tab.ai', icon: '✨', activePaths: ['/insights/ai-impact', '/insights/engineering', '/insights/recommendations'] },
      // Delivery is a HUB: delivery + bottlenecks + DORA + SPACE + benchmarking +
      // funnel are drill-down slide-outs of this one tab (their old routes
      // redirect here with ?panel=). activePaths keeps the tab highlighted on the
      // retired routes while they redirect in. [insights consolidation]
      { id: '/insights/delivery', labelKey: 'tab.delivery', icon: 'workflow', activePaths: ['/insights/bottlenecks', '/insights/dora', '/insights/space', '/insights/benchmarking', '/insights/funnel'] },
      // Autonomy Health — "are manager/agent-created tickets actually completing
      // their lifecycle autonomously?". Its own tab because it answers a question
      // no delivery metric does (per-ORIGIN funnel + the autonomous-vs-human hop
      // split); it is ALSO a Delivery-hub drill-down panel so the dashboard cards
      // and the Brain can open the same lens in a slide-out.
      { id: '/insights/autonomy', labelKey: 'tab.autonomy', icon: 'bot' },
      // Finance is a HUB: FinOps spend + Investment Allocation + DevFinOps (R&D /
      // SOC / audit) are drill-down slide-outs of this one tab (their old routes
      // redirect here with ?drill=). activePaths keeps the tab highlighted on the
      // retired routes while they redirect in. [insights consolidation]
      // Named Costs: Money (`/finance`) is the business's own finance page.
      { id: '/insights/finance', labelKey: 'tab.costs', icon: 'billing', activePaths: ['/finops', '/insights/allocation'] },
      // DevEx is a HUB: survey results + survey management (the retired /surveys
      // page) are drill-down slide-outs of this one tab. activePaths keeps the tab
      // highlighted on /surveys while it redirects in (?panel=surveys). [insights consolidation]
      { id: '/insights/devex', labelKey: 'tab.devex', icon: '🩺', activePaths: ['/surveys'] },
      { id: '/insights/compliance', labelKey: 'tab.compliance', icon: 'check' },
      { id: '/alerts', labelKey: 'tab.alerts', icon: '🔔' },
      // Periodic lens review snapshots (monthly/quarterly/annual cadence).
      { id: '/insights/snapshots', labelKey: 'tab.snapshots', icon: '🗓' },
      // Record import — the manual board-deck datasets (headcount, positions, R&D
      // financials, support/incidents/uptime, AI adoption) that the People, R&D,
      // Quality and AI lenses above read. It is a tab HERE because that is where
      // the imported rows show up; the page had no door at all before this.
      { id: '/import', labelKey: 'tab.import', icon: 'download' },
    ],
  },
  {
    // Growth was built in 0412 and never linked from anywhere — the page existed
    // but no route in the app reached it, so the whole marketing surface was
    // dead. It is a destination in its own right now that it also owns connected
    // mailboxes and the campaign studio (0414).
    // The CMO's surface. It keeps `/growth` rather than resolving to
    // `/seat/growth`: where a real product surface already exists it wins over
    // the kernel's generic domain view, and one destination may not have two
    // hrefs.
    id: 'growth', labelKey: 'group.growth', icon: '📣', href: '/growth',
    seat: 'CMO', stage: 'reach',
    match: ['/growth'],
    tabKind: 'query', basePath: '/growth',
    tabs: [
      { id: '', labelKey: 'tab.mailboxes', icon: 'mail' },
      { id: 'audiences', labelKey: 'tab.audiences', icon: '👥' },
      { id: 'senders', labelKey: 'tab.senders', icon: 'arrow-up' },
      { id: 'brand', labelKey: 'tab.brand', icon: '🎨' },
      { id: 'templates', labelKey: 'tab.growthTemplates', icon: 'template' },
      { id: 'campaigns', labelKey: 'tab.campaigns', icon: '📣' },
    ],
  },
  {
    // Messaging, whichever wire it arrives on. Mail is the default tab; Phone is
    // the Business Phone console — numbers, SMS, calls, credit and the statement.
    //
    // Phone is a TAB here rather than a destination of its own because it answers
    // the question this destination already asks — what has this business said,
    // and to whom — on a second channel. `/crm/phone` stays what it always was: the
    // public page that SELLS the add-on, which is a different audience and lives in
    // the marketing shell.
    id: 'inbox', labelKey: 'group.inbox', icon: '✉', href: '/inbox',
    seat: 'CMO', stage: 'run',
    match: ['/inbox'],
    tabKind: 'query', basePath: '/inbox',
    tabs: [
      { id: '', labelKey: 'tab.mail', icon: '✉' },
      { id: 'phone', labelKey: 'tab.phone', icon: 'mobile' },
    ],
  },
  // ── RUN — the business seats ─────────────────────────────────────────────
  // Each resolves to the kernel domain surface PRD 20 built (`/seat/<domain>`),
  // under its PRODUCT name with the seat as a trailing chip: "you are going to
  // Finance, which the CFO owns" reads correctly; "you are going to CFO" does
  // not. The `seat` nav group that used to sit here — a door labelled *door* —
  // is deleted; these rows and the footer chips are how you reach a seat now.
  {
    // The CFO's destination (PRD 19 B1): runway and cashflow — BurnRateOS's Runway
    // Tracker and Cashflow Visualizer — over the finance facts the rollup writes
    // and the numbers the founder declared, each labelled with its provenance.
    // `/seat/finance` stays in `match` so the row still lights on the generic entity
    // view of the same domain, exactly as `investor` keeps `/seat/investor`.
    id: 'finance', labelKey: 'group.finance', icon: 'billing', href: '/finance',
    seat: 'CFO', stage: 'run',
    match: ['/finance', '/seat/finance'],
    tabKind: 'query', basePath: '/finance',
    tabs: [
      { id: '', labelKey: 'tab.runway', icon: 'clock' },
      { id: 'cashflow', labelKey: 'tab.cashflow', icon: 'insights' },
      // PRD 25 A6: the vertical's KPI dashboard, installed from the Marketplace.
      { id: 'dashboard', labelKey: 'tab.dashboard', icon: 'board' },
      // What the CFO's seat SENDS: scheduled reports (board packs + the computed
      // reports) and the validation engagements those numbers rest on.
      { id: 'reports', labelKey: 'tab.reports', icon: 'calendar' },
    ],
  },
  { id: 'revenue', labelKey: 'group.revenue', icon: '📈', href: '/seat/revenue', match: ['/seat/revenue'], seat: 'CRO', stage: 'run' },
  { id: 'people', labelKey: 'group.people', icon: '🧑‍🤝‍🧑', href: '/seat/people', match: ['/seat/people'], seat: 'HR', stage: 'run' },
  // Learning keeps `/learning` rather than resolving to a generic domain view, for
  // the reason stated on Growth and Hiring: where a real product surface exists it
  // wins, and one destination may not have two hrefs. The surface is curricula
  // (paths over courses), the prerequisite-gated catalogue, and the workspace's own
  // xAPI Learning Record Store.
  { id: 'learning', labelKey: 'group.learning', icon: 'brain', href: '/learning', match: ['/learning'], seat: 'HR', stage: 'make' },
  {
    // Hiring keeps `/hiring` rather than resolving to `/seat/hiring`, for the reason
    // stated on Growth two rows up: where a real product surface exists it wins over the
    // kernel's generic domain view, and one destination may not have two hrefs. The ATS
    // is that surface — the board of candidates by stage, the interview kits that score
    // them and the offers that close them. `/seat/hiring` stays in `match` so the row
    // still lights up on the generic entity view of the same domain.
    id: 'hiring', labelKey: 'group.hiring', icon: '🤝', href: '/hiring',
    seat: 'Recruiter', stage: 'run',
    match: ['/hiring', '/seat/hiring'],
    tabKind: 'query', basePath: '/hiring',
    tabs: [
      { id: '', labelKey: 'tab.pipeline', icon: 'workflow' },
      // Where candidates come FROM, before there is a pipeline to put them in:
      // the job feeds this workspace pulls, and the listings they returned.
      { id: 'sourcing', labelKey: 'tab.sourcing', icon: 'search' },
      { id: 'kits', labelKey: 'tab.interviewKits', icon: '📋' },
      { id: 'offers', labelKey: 'tab.offers', icon: 'edit' },
    ],
  },
  // The résumé workbench — the same Recruiter seat, turned around. `/seat/hiring` is the
  // EMPLOYER's view (requisitions, candidates, offers); this is the document side, which
  // the platform has measured for a long time and could not, until now, help anybody
  // write: rewrite a bullet to XYZ, merge four versions into one, grade it with the gaps
  // named, and put it in front of a colleague for review. A tab of `/seat/hiring` would
  // file "help me with my résumé" inside somebody else's funnel.
  { id: 'career', labelKey: 'group.career', icon: '📄', href: '/career', match: ['/career'], seat: 'Recruiter', stage: 'admin' },
  {
    // The flagship destination of the founder framing, and until IN-3 a one-line row
    // with nothing under it: the surfaces the framing promises had nowhere to mount,
    // and the generic entity browser that reaches `companies` is a table viewer, not
    // a destination. The tab set is settled against IN-1 and IN-2 deliberately — the
    // Companies view has a PROJECT list and an INVESTOR list to show because those two
    // exist, rather than shipping empty and growing them.
    //
    // `/seat/investor` stays in `match` so the row still lights up on the generic
    // entity view of the same domain, exactly as `hiring` keeps `/seat/hiring`.
    id: 'investor', labelKey: 'group.investor', icon: 'briefcase', href: '/investor',
    seat: 'CEO', stage: 'run',
    match: ['/investor', '/seat/investor'],
    tabKind: 'query', basePath: '/investor',
    tabs: [
      { id: '', labelKey: 'tab.companies', icon: 'workspace' },
      // B2. The company's face in the marketplace — BurnRateOS's business directory,
      // merged onto `companies` as a facet. The wizard on this tab is how a founder
      // who registered to list a startup creates their first company.
      { id: 'listing', labelKey: 'tab.listing', icon: 'megaphone' },
      // Investors who pressed "express interest" on that card — deal-flow rows
      // narrowed to this company, triaged with the CRO's own statuses.
      { id: 'inquiries', labelKey: 'tab.inquiries', icon: 'mail' },
      // The raise itself — the `investment_opportunities` row, its ask and its stage.
      { id: 'round', labelKey: 'tab.round', icon: 'target' },
      // IN-2. Invited to the COMPANY, so one NDA, one watermark identity, one expiry
      // and one revocation reach every room — which is why this is not a sub-view of
      // the data room.
      { id: 'investors', labelKey: 'tab.investorList', icon: 'people' },
      { id: 'dataroom', labelKey: 'tab.dataRoom', icon: 'folder' },
      // The retention mechanic: a REQUIRED document at `requested` is a gap, and its
      // category names the seat that closes it.
      { id: 'diligence', labelKey: 'tab.diligence', icon: 'check' },
      // IN-4. `rfpService` company-scoped rather than forked.
      { id: 'pack', labelKey: 'tab.pack', icon: 'document' },
    ],
  },
  { id: 'governance', labelKey: 'group.governance', icon: '🛡', href: '/seat/governance', match: ['/seat/governance'], seat: 'Security', stage: 'run' },
  { id: 'support', labelKey: 'group.support', icon: '💬', href: '/seat/support', match: ['/seat/support'], seat: 'Support', stage: 'run' },
  {
    // The bridge from a Canvas idea to a live customer-facing experience:
    // one install rail, independently consented capabilities, and host surfaces.
    id: 'embedded', labelKey: 'group.embedded', icon: 'code', href: '/embedded',
    seat: 'CTO', stage: 'reach',
    match: ['/embedded', '/embed'],
  },
  {
    id: 'quality', labelKey: 'group.quality', icon: '🐞', href: '/quality',
    seat: 'CTO', stage: 'make',
    match: ['/quality'],
    tabKind: 'query', basePath: '/quality',
    tabs: [
      { id: '', labelKey: 'tab.errors', icon: '🐞' },
      { id: 'collectors', labelKey: 'tab.collectors', icon: '🔌' },
      { id: 'feedback', labelKey: 'tab.feedback', icon: '💬' },
    ],
  },
  {
    // Reliability: the detect→respond loop under ONE destination — active Monitoring
    // (diagram boards + monitor pins; a breach opens an incident) folded together with
    // Incident Management (war rooms + on-call + escalation + contacts). Sub-views are
    // ?tab= pills on the /incidents page; the retired /monitoring route redirects into
    // ?tab=monitors so old deep links still resolve (kept in `match` for highlighting).
    id: 'reliability', labelKey: 'group.reliability', icon: '🚨', href: '/incidents',
    seat: 'CTO', stage: 'make',
    match: ['/incidents', '/monitoring'],
    tabKind: 'query', basePath: '/incidents',
    tabs: [
      { id: '', labelKey: 'tab.incidents', icon: '🚨' },
      { id: 'monitors', labelKey: 'tab.monitors', icon: '📡' },
      { id: 'oncall', labelKey: 'tab.oncall', icon: 'clock' },
      { id: 'escalation', labelKey: 'tab.escalation', icon: 'arrow-up' },
      { id: 'contacts', labelKey: 'tab.contacts', icon: 'person' },
      { id: 'reporting', labelKey: 'tab.reporting', icon: '📊' },
    ],
  },
  // Live orchestration: in-flight runs + the live DAG as the workspace. Authoring
  // stays on Creation Canvas (`/create`); this is the agents' own live work, so it
  // sits with the team that does it (Make), not with Idea.
  { id: 'orchestration', labelKey: 'group.orchestration', icon: '◎', href: '/orchestration', match: ['/orchestration'], seat: 'Brain', stage: 'make' },
  // Knowledge is now ONE destination. SOPs / Processes / Documents / Training are
  // no longer separate tabs — they are a single template-driven library with the
  // training + compliance lens surfaced on the home. The former "Library" group is
  // folded in here: its reusable assets (Skills / Personas / Prompts) become tabs of
  // Knowledge, and "Content" is replaced by knowledge documents themselves.
  {
    id: 'knowledge', labelKey: 'group.knowledge', icon: '📖', href: '/knowledge',
    seat: 'Support', stage: 'make',
    match: ['/knowledge', '/content-manager', '/skills', '/personas', '/prompts', '/facts'],
    tabKind: 'route',
    tabs: [
      { id: '/knowledge', labelKey: 'tab.knowledge', icon: '📖' },
      { id: '/skills', labelKey: 'tab.skills', icon: '⭐' },
      { id: '/personas', labelKey: 'tab.personas', icon: '👤' },
      { id: '/prompts', labelKey: 'tab.prompts', icon: '📚' },
      // Structured, queryable fact store (subject·predicate·object triples).
      { id: '/facts', labelKey: 'tab.facts', icon: 'database' },
    ],
  },
  // ── REACH ────────────────────────────────────────────────────────────────
  // The second front door. Canvas is "I have an idea"; the marketplace is "I
  // have a business" — and both end in a company you run. Public, so rung 0.
  // Agents are a FAMILY inside it, never a destination of their own (§11.5).
  // `/templates` is in `match` rather than a row of its own. A template is a
  // KIND of listing — it has a marketplace chip, it is published from the
  // gallery, and it is offered from the starting-point picker under every
  // prompt bar. A second door beside the marketplace would suggest a second
  // catalogue, which is precisely what the consolidation removed.
  { id: 'marketplace', labelKey: 'group.marketplace', icon: '🛒', href: '/marketplace', match: ['/marketplace', '/talent', '/templates'], seat: 'platform', stage: 'reach' },
  // The SUPPLY side of that same door (PRD 24). `/marketplace` is where you buy
  // what the platform and its sellers made; `/developers` is where a vendor
  // becomes one of those sellers, and where an admin sees what this workspace has
  // installed. A separate destination rather than a marketplace tab because its
  // audience is a company that may not be a customer at all — which is the whole
  // premise of a publisher being distinct from a tenant.
  { id: 'developers', labelKey: 'group.developers', icon: 'tools', href: '/developers', match: ['/developers'], seat: 'platform', stage: 'reach' },
  // EVERY account's own sales programme — pipeline, campaigns, weekly goals,
  // reports, payouts and the referral link, all scoped to the person who owns
  // them. It used to be a row only a `sales` account type could see, which read
  // the product backwards: an associate selling Builderforce needs a CRM, and so
  // does every founder who ships something on it. The workspace was already
  // keyed by `ownerUserId` — nothing was shared, only gated — so opening it took
  // removing the gate, not building a second hub (see `SalesWorkspaceService`).
  //
  // REACH, not a stage of its own: selling what you made is the same act as being
  // found for it. See the `STAGES` header for why `expand` is gone.
  { id: 'sales', labelKey: 'group.sales', icon: '📈', href: '/sales', match: ['/sales'], seat: 'CRO', stage: 'reach' },
  // The platform owner's view of the sales programme. `/admin/sales`, NOT
  // `/sales`: `/sales` is EVERY account's own sales programme, and a superadmin
  // opening it reads their own pipeline, not the platform's. Same reports,
  // aggregated across every associate, filterable to one. REACH, with the hub it
  // reports on — see the `sales` row above.
  {
    id: 'sales-admin', labelKey: 'group.salesProgramme', icon: 'admin', href: '/admin/sales',
    match: ['/admin/sales'], superadminOnly: true, seat: 'CRO', stage: 'reach',
  },
  // Escrow mediation, from the workspace's side. Owned by the CFO because what a
  // ruling decides is where held money goes, and filed under RUN rather than ADMIN
  // because a dispute is live work with a counterparty waiting on it, not a setting.
  { id: 'disputes', labelKey: 'group.disputes', icon: 'flag', href: '/disputes', match: ['/disputes'], seat: 'CFO', stage: 'run' },
  // ── ADMIN ────────────────────────────────────────────────────────────────
  {
    id: 'settings', labelKey: 'group.settings', icon: '⚙', href: '/settings',
    seat: 'platform', stage: 'admin', railHidden: true,
    match: ['/settings', '/security', '/billing', '/tenants'],
    tabKind: 'route',
    tabs: [
      { id: '/settings', labelKey: 'tab.settings', icon: '⚙', activePaths: [] },
      // The insight LENS (CEO/CFO/CTO/CISO/PMO/EM) — which role's view of the
      // dashboards you get. Named "Viewpoint" so it is not read as Settings'
      // "Personality", which is the user's psychometric profile (PRD 21 §7).
      { id: '/settings/viewpoint', labelKey: 'tab.viewpoint', icon: '🎯' },
      { id: '/security', labelKey: 'tab.security', icon: '🔒' },
      { id: '/settings/integrations', labelKey: 'tab.integrations', icon: '🔌' },
      // The tenant's named model configs (`tenant_models`). These have fed every
      // model picker since 0211 while having no front door of their own — the only
      // way a row appeared was as a side effect of publishing from LLM Studio.
      { id: '/settings/my-llms', labelKey: 'tab.myLlms', icon: '🧠' },
      // `/billing`, NOT `/pricing`. A signed-in customer clicking "Billing" is
      // asking what they are on and where their money goes — `/pricing` is the
      // marketing comparison for somebody deciding whether to buy, and it answers
      // none of those questions. The console links OUT to it.
      { id: '/billing', labelKey: 'tab.billing', icon: '💳', activePaths: ['/billing'] },
      { id: '/tenants', labelKey: 'tab.tenant', icon: '🏢' },
    ],
  },
  {
    // Platform Admin: superadmin-only. The 19 capabilities are consolidated into
    // 10 top-level GROUPS (ADMIN_GROUP_META — the single source of truth, shared
    // with the admin page). Each group is an entry in the shared <ShellIndex>
    // (query kind, ?tab=…); a group's sub-views are an inner <DestinationIndex>
    // (?sub=…) on the page. The default group (Overview) uses id '' so a bare
    // /admin highlights it.
    id: 'admin', labelKey: 'group.admin', icon: '⚙', href: '/admin', match: ['/admin'], superadminOnly: true,
    seat: 'platform', stage: 'admin', railHidden: true,
    tabKind: 'query', basePath: '/admin',
    tabs: ADMIN_GROUP_META.map((g) => ({ id: g.id, labelKey: g.labelKey, icon: g.icon })),
  },
];

/**
 * The public surface lives in `publicDestinations.ts` — the seam this file was
 * split along (the rail is where a SIGNED-IN person goes; that is which pages a
 * SIGNED-OUT one can reach). Import it FROM THERE.
 *
 * This file used to re-export it (`export * from './publicDestinations'`) so no
 * call site had to move, and that convenience closed a loop: the public half is
 * a PROJECTION over `NAV_GROUPS`, so it imports this file, and re-exporting it
 * back made the two mutually dependent. Nothing read across the loop at
 * module-evaluation time, so it never fired — but it is the same shape as the
 * one that took the whole site down from `aiInsightPanels`, and the six call
 * sites it was protecting were a one-line change each.
 *
 * A projection depends on its source. Never the reverse.
 */

/**
 * The mobile bottom bar — five high-traffic destinations per audience.
 *
 * A curated SUBSET, and it lives in the registry for the same reason everything
 * else does: it was a fifth list of hrefs and labels, and the ratchet found it.
 * `icon` is an id rather than a node so this file stays free of JSX; the one
 * non-emoji id (`mascot`) is resolved by the component that renders it.
 */
export interface BottomNavItem {
  href: string;
  /** i18n key under `nav`. */
  labelKey: string;
  icon: string;
  exactMatch?: boolean;
  /** Priority CTA treatment (e.g. Sign In when logged out). */
  accent?: boolean;
}

export const MASCOT_ICON = 'mascot';

export function bottomNavFor(
  isAuthenticated: boolean,
  isSuperadmin: boolean,
  isFreelancer = false,
  isSales = false,
): BottomNavItem[] {
  if (!isAuthenticated) {
    return [
      { href: '/', labelKey: 'tab.home', icon: '🏠', exactMatch: true },
      { href: '/features', labelKey: 'bottom.product', icon: '✨' },
      { href: '/marketplace', labelKey: 'group.marketplace', icon: MASCOT_ICON },
      { href: '/pricing', labelKey: 'bottom.pricing', icon: '💳' },
      { href: '/login', labelKey: 'bottom.signIn', icon: '🔑', accent: true },
    ];
  }
  // Shared final slot: superadmins manage the platform (Admin), everyone else
  // manages their own account (Settings). One definition, used by every bar.
  const accountSlot: BottomNavItem = isSuperadmin
    ? { href: '/admin', labelKey: 'group.admin', icon: '⚙' }
    : { href: '/settings', labelKey: 'group.settings', icon: '⚙', exactMatch: true };

  if (isFreelancer) {
    return [
      { href: '/freelancer/dashboard', labelKey: 'tab.home', icon: '🏠' },
      { href: '/freelancer/profile', labelKey: 'group.myProfile', icon: '👤' },
      { href: '/marketplace', labelKey: 'group.marketplace', icon: MASCOT_ICON },
      { href: '/freelancer/timecard', labelKey: 'group.timecard', icon: '⏱' },
      accountSlot,
    ];
  }
  if (isSales) {
    return [
      { href: '/sales', labelKey: 'group.sales', icon: '📈' },
      { href: '/media', labelKey: 'group.library', icon: '🗂' },
      accountSlot,
    ];
  }
  // Builder: the canvas leads, because the canvas is the front door — the bar's
  // first slot used to be `/dashboard`, which is the destination §6.8 exists to
  // stop landing people on.
  return [
    { href: CANVAS_ROUTE, labelKey: 'rail.world', icon: 'globe' },
    { href: '/projects', labelKey: 'group.projects', icon: '📁' },
    { href: '/workforce', labelKey: 'place.team', icon: MASCOT_ICON },
    { href: '/insights', labelKey: 'group.insights', icon: '📈' },
    accountSlot,
  ];
}

/** The registry's rows for one stage, in declaration order. */
export function groupsForStage(groups: readonly NavGroup[], stage: Stage): NavGroup[] {
  return groups.filter((group) => group.stage === stage);
}

/**
 * The RESTRICTED navigation for a freelancer / gig account (users.account_type =
 * 'freelancer'). A for-hire worker never sees Canvas, Brain, projects, insights,
 * etc. — only their for-hire profile, the gigs they can bid on / are engaged with,
 * their timecard, and account settings. Kept as its own list (not a filter of the
 * builder nav) because it is a deliberately different, minimal destination set.
 */
/**
 * The for-hire WORKER destinations: profile / find work / timecard. Shared so both
 * the restricted freelancer shell AND an opted-in builder's nav surface the exact
 * same set — never re-inlined in two places.
 */
export const FOR_HIRE_NAV_GROUPS: NavGroup[] = [
  { id: 'freelancer-dashboard', labelKey: 'group.myDashboard', icon: '🏠', href: '/freelancer/dashboard', match: ['/freelancer/dashboard'], seat: 'platform', stage: 'admin' },
  { id: 'freelancer-profile', labelKey: 'group.myProfile', icon: '👤', href: '/freelancer/profile', match: ['/freelancer/profile'], seat: 'platform', stage: 'admin' },
  { id: 'freelancer-gigs', labelKey: 'group.findWork', icon: '🔎', href: '/marketplace?family=talent&kind=gig', match: ['/marketplace', '/freelancer/gigs'], seat: 'platform', stage: 'admin' },
  { id: 'freelancer-workspace', labelKey: 'group.myWorkspace', icon: '🛠', href: '/freelancer/workspace', match: ['/freelancer/workspace'], seat: 'platform', stage: 'admin' },
  { id: 'freelancer-timecard', labelKey: 'group.timecard', icon: '⏱', href: '/freelancer/timecard', match: ['/freelancer/timecard'], seat: 'platform', stage: 'admin' },
  // What I have earned, what the platform took, and where the money goes. A
  // destination rather than a Timecard tab: a timecard is hours on ONE engagement,
  // while earnings span every workspace that has ever paid this person — which is the
  // second axis (`subject_own_rows`) the whole for-hire shell is built on.
  { id: 'freelancer-earnings', labelKey: 'group.earnings', icon: 'billing', href: '/freelancer/earnings', match: ['/freelancer/earnings'], seat: 'platform', stage: 'admin' },
  // Mediation. Listed even when there are none, because a dim row is an invitation
  // and a missing one is a secret — and "what happens if this goes wrong" is a
  // question somebody asks BEFORE it does.
  { id: 'freelancer-disputes', labelKey: 'group.disputes', icon: 'flag', href: '/freelancer/disputes', match: ['/freelancer/disputes'], seat: 'platform', stage: 'admin' },
];

export const FREELANCER_NAV_GROUPS: NavGroup[] = [
  ...FOR_HIRE_NAV_GROUPS,
  {
    // A gig account's personal settings live on /settings (Account / Personality /
    // Sessions sub-tabs) — the same place a builder manages their own account. The
    // Workspace sub-tab self-hides without a tenant, and the tenant-only sub-routes
    // (integrations / api-keys) are never linked here.
    id: 'settings', labelKey: 'group.settings', icon: '⚙', href: '/settings',
    seat: 'platform', stage: 'admin', railHidden: true,
    match: ['/settings'],
    tabKind: 'route',
    tabs: [
      { id: '/settings', labelKey: 'tab.settings', icon: '⚙' },
    ],
  },
];

/** Route prefixes a freelancer account is allowed to reach in the app shell. Used
 *  by both the nav (which groups to show) and the route guard (redirect away from
 *  anything else). Public/marketing routes are handled separately by the shell. */
export const FREELANCER_ALLOWED_PREFIXES = ['/freelancer'];

/** Paths a freelancer may reach by EXACT match only — the settings root holds their
 *  personal account controls, but the tenant-scoped `/settings/*` sub-routes
 *  (integrations, api-keys) stay off-limits (they 401 for a tenantless account), so
 *  we intentionally do not allow the `/settings` prefix. `/security` is kept
 *  reachable for old deep links; it degrades to a "no workspace" state. */
export const FREELANCER_ALLOWED_EXACT = ['/settings', '/security'];

/** Focused navigation for referral and sales-associate accounts. */
export const SALES_NAV_GROUPS: NavGroup[] = [
  // REACH, not RUN — selling is growing the business, not running day-to-day
  // operations, and RUN is where the operational rows live. Same row, same stage
  // as the one every other account now gets in `NAV_GROUPS`.
  { id: 'sales', labelKey: 'group.sales', icon: '📈', href: '/sales', match: ['/sales'], seat: 'CRO', stage: 'reach' },
  { id: 'settings', labelKey: 'group.settings', icon: '⚙', href: '/settings', match: ['/settings'], seat: 'platform', stage: 'admin', railHidden: true },
];

/** The nav destinations for the current account type — the ONE place the
 *  freelancer-vs-builder nav split is decided, so the Sidebar + ShellIndex and
 *  the route guard never drift. A dedicated freelancer gets the restricted shell; a
 *  builder who opted in to being hired (`availableForHire`) keeps the full builder
 *  nav PLUS the for-hire worker destinations. */
export function navGroupsForAccountType(isFreelancer: boolean, availableForHire = false, isSales = false): NavGroup[] {
  if (isSales) return SALES_NAV_GROUPS;
  if (isFreelancer) return FREELANCER_NAV_GROUPS;
  return availableForHire ? [...NAV_GROUPS, ...FOR_HIRE_NAV_GROUPS] : NAV_GROUPS;
}

export function isSalesAllowedPath(pathname: string): boolean {
  return pathname === '/sales' || pathname.startsWith('/sales/')
    || isCanvasRoute(pathname)
    || pathname === '/settings' || pathname.startsWith('/settings/')
    // An associate is paid through this product, so the payout console and the
    // connected mailbox their hub embeds have to be reachable — bouncing them
    // back to `/sales` was why "connect your bank account" had nowhere to land.
    || pathname === '/billing' || pathname.startsWith('/billing/')
    || pathname === '/inbox' || pathname === '/media'
    || pathname === '/security';
}

/** Whether a freelancer account may view this in-app path (else redirect). */
export function isFreelancerAllowedPath(pathname: string): boolean {
  if (FREELANCER_ALLOWED_EXACT.includes(pathname)) return true;
  return FREELANCER_ALLOWED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Longest-prefix match so /create/build resolves to Canvas, /settings/api-keys to
 * Settings, etc.
 *
 * `groups` defaults to the BUILDER registry, which is the right answer for a
 * question about the product's own routes (which public page carries in-app
 * tabs). It is a parameter because it is NOT the right answer for a question
 * about a VISITOR — a sales associate navigates `SALES_NAV_GROUPS` and a
 * freelancer `FREELANCER_NAV_GROUPS`, so resolving their route against the
 * builder registry returns nothing and every consumer of "which destination am I
 * on" degrades: the rail loses its highlight, the shell panel opens with the
 * generic "Panel" title, and the index column disappears. Callers that know the
 * account pass its groups (see `useNavGroups`).
 */
export function findActiveGroup(pathname: string, groups: readonly NavGroup[] = NAV_GROUPS): NavGroup | undefined {
  let best: NavGroup | undefined;
  let bestLen = -1;
  for (const g of groups) {
    for (const m of g.match) {
      if (pathname === m || pathname.startsWith(`${m}/`) || (m !== '/settings' && pathname.startsWith(m))) {
        if (m.length > bestLen) { best = g; bestLen = m.length; }
      }
    }
  }
  return best;
}

/** Resolve the active route-tab id within a group (longest matching href wins). */
export function activeRouteTabId(group: NavGroup, pathname: string): string | undefined {
  if (group.tabKind !== 'route' || !group.tabs) return undefined;
  let best: string | undefined;
  let bestLen = -1;
  for (const t of group.tabs) {
    const ok = isNavItemActive(pathname, { href: t.id, activePaths: t.activePaths, exactMatch: t.id === '/settings' });
    if (ok && t.id.length > bestLen) { best = t.id; bestLen = t.id.length; }
  }
  return best;
}

/** Build the href for a tab (query tabs append ?tab=, default tab omits it). */
export function tabHref(group: NavGroup, tab: NavTab): string {
  if (group.tabKind === 'query') {
    return tab.id ? `${group.basePath}?tab=${tab.id}` : (group.basePath ?? group.href);
  }
  return tab.id;
}
