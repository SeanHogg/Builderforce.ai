import { type QuestionnaireTool, type QuizTool, scoreQuestionnaire, scoreQuiz } from './toolTypes.js';
// ─────────────────────────────────────────────────────────────────────────────
// Agentic Maturity Diagnostic (questionnaire) — the flagship. Also has a
// telemetry-derived "from your data" mode (see toolDataProviders.ts), which the
// generic engine surfaces because a data provider is registered for this id.
// ─────────────────────────────────────────────────────────────────────────────

export const agenticMaturity: QuestionnaireTool = {
  id: 'agentic-maturity',
  name: 'Agentic Maturity Diagnostic',
  tagline: 'Rate how your organization runs across six practices — CMMI-style.',
  icon: '📈',
  category: 'delivery',
  kind: 'questionnaire',
  about:
    'A CMMI/COBIT-style maturity model that rates how your technology organization actually runs across six practices — software delivery, release & operations (DORA), quality assurance, project management, agentic AI operations, and governance & security — on a 1–5 scale (Initial → Optimizing). Rate each statement, or sign in to score it objectively from your real delivery data, and get a prioritized plan to mature and innovate.',
  scale: [
    { value: 1, label: 'Initial' }, { value: 2, label: 'Managed' }, { value: 3, label: 'Defined' },
    { value: 4, label: 'Quantitatively Managed' }, { value: 5, label: 'Optimizing' },
  ],
  sections: [
    {
      key: 'delivery', name: 'Software Delivery', description: 'How predictably work flows from start to done — cycle time, WIP discipline, and rework.',
      questions: [
        { id: 'delivery_cycle', text: 'Work items move from "in progress" to "done" within a predictable, short cycle time.' },
        { id: 'delivery_wip', text: 'The team limits work-in-progress and finishes started work before pulling more.' },
        { id: 'delivery_rework', text: 'Completed work rarely has to be reopened or redone.' },
        { id: 'delivery_estimation', text: 'Delivery dates are forecast from historical throughput, not guessed.' },
      ],
      recommendations: {
        2: 'Make work visible: put every task on the board and define a clear "done" so cycle time can be measured at all.',
        3: 'Standardize a WIP limit per lane and a definition-of-ready/done so flow is consistent across teams, not per-person.',
        4: 'Track cycle time and rework as managed metrics with targets; review them every iteration and act on regressions.',
        5: 'Forecast delivery from throughput distributions and continuously tune flow — let the data drive process changes.',
      },
    },
    {
      key: 'devops', name: 'Release & Operations (DORA)', description: 'Deployment frequency, change-failure-rate, and time-to-restore — the DORA four keys.',
      questions: [
        { id: 'devops_freq', text: 'Changes are deployed to production frequently (at least weekly).' },
        { id: 'devops_automation', text: 'Deployments are automated and require no manual hand-holding.' },
        { id: 'devops_cfr', text: 'Deployments rarely cause a failure that needs a fix or rollback.' },
        { id: 'devops_mttr', text: 'When a deployment does fail, service is restored quickly (within hours).' },
      ],
      recommendations: {
        2: 'Capture deployments as events so frequency, failure rate, and restore time can be measured at all.',
        3: 'Automate the deploy pipeline and standardize it across projects so releases are repeatable, not bespoke.',
        4: 'Manage the DORA four keys against targets; add automated rollback and alerting to drive down MTTR.',
        5: 'Use progressive delivery (canary/feature flags) and treat DORA trends as the input to continuous release tuning.',
      },
    },
    {
      key: 'quality', name: 'Quality Assurance', description: 'How well work is verified before and after it ships — CI health, escaped defects, and outcome quality.',
      questions: [
        { id: 'quality_ci', text: 'Changes pass automated tests/CI before they merge.' },
        { id: 'quality_coverage', text: 'Critical paths are covered by automated tests, not just manual checks.' },
        { id: 'quality_escaped', text: 'Defects are rarely found in production after release.' },
        { id: 'quality_feedback', text: 'Quality findings feed back into the backlog and get fixed, not ignored.' },
      ],
      recommendations: {
        2: 'Add CI that runs on every change and block merges on red so quality is verified before it ships.',
        3: 'Standardize a coverage bar and a triage path for findings so quality practice is consistent across teams.',
        4: 'Measure CI pass rate and escaped-defect rate as managed metrics; gate releases on them.',
        5: 'Close the loop automatically — route detected defects to a fix agent and track quality outcomes per change.',
      },
    },
    {
      key: 'project_management', name: 'Project Management', description: 'Planning, board hygiene, and throughput — how well work is organized and tracked.',
      questions: [
        { id: 'pm_planning', text: 'Work is planned into prioritized, well-described items before it starts.' },
        { id: 'pm_hygiene', text: 'The board reflects reality — statuses are current and stale items are groomed.' },
        { id: 'pm_throughput', text: 'The team delivers a steady, predictable amount of work each iteration.' },
        { id: 'pm_ceremony', text: 'Regular ceremonies (standup, planning, retro) actually happen and drive decisions.' },
      ],
      recommendations: {
        2: 'Adopt a single board for all work with clear statuses so planning and tracking have a home.',
        3: 'Standardize prioritization and grooming so the board stays trustworthy across teams.',
        4: 'Track throughput and board-hygiene as metrics; run data-informed planning and retros.',
        5: 'Drive portfolio-level planning from forecast and capacity — plan by evidence, not opinion.',
      },
    },
    {
      key: 'agentic_ops', name: 'Agentic AI Operations', description: 'How effectively the organization adopts AI agents, picks the right models, and controls AI cost.',
      questions: [
        { id: 'agentic_adoption', text: 'AI agents do meaningful delivery work, not just experiments.' },
        { id: 'agentic_effectiveness', text: 'We know which agents/models actually ship working changes and route work accordingly.' },
        { id: 'agentic_cost', text: 'AI spend is attributed to work and managed against a budget.' },
        { id: 'agentic_governance', text: 'Agent actions are reviewed/approved where it matters, with an audit trail.' },
      ],
      recommendations: {
        2: 'Put agents on real tasks on the board and capture their runs so adoption and outcomes are visible.',
        3: 'Standardize how agents are assigned and which models are approved so usage is consistent and governed.',
        4: 'Manage AI effectiveness and cost-per-outcome as metrics; route by measured success rate, not habit.',
        5: 'Let learned routing and outcome scoring continuously optimize which agent/model does which work.',
      },
    },
    {
      key: 'governance', name: 'Governance & Security', description: 'Roles, approvals, auditability, and risk control over both human and agent work.',
      questions: [
        { id: 'gov_roles', text: 'Access is governed by clear roles — people and agents only do what their role allows.' },
        { id: 'gov_approvals', text: 'High-impact actions require explicit human approval before they take effect.' },
        { id: 'gov_audit', text: 'Every significant action is recorded in an immutable audit trail.' },
        { id: 'gov_compliance', text: 'We can produce evidence for security/compliance reviews without a fire drill.' },
      ],
      recommendations: {
        2: 'Assign workspace roles and turn on approval gates for high-impact actions.',
        3: 'Document who-can-do-what and standardize approval policies across projects.',
        4: 'Review the audit trail routinely and measure approval/escape rates.',
        5: 'Generate compliance evidence on demand from the audit trail and continuously tighten policy.',
      },
    },
  ],
  score(answers) { return scoreQuestionnaire(this, answers); },
};

// ─────────────────────────────────────────────────────────────────────────────
// AI Development Maturity (quiz) — a level-banded assessment of how AI-native the
// *development workflow* is (idea-to-customer speed, prototype fidelity, who can
// ship, org-level impact). Single-select prose answers per dimension, each mapping
// to a maturity level — distinct from the CMMI-style agenticMaturity above, which
// rates statements across six operating practices.
// ─────────────────────────────────────────────────────────────────────────────

export const aiDevMaturity: QuizTool = {
  id: 'ai-dev-maturity',
  name: 'AI Development Maturity',
  tagline: 'See how AI-native your development workflow really is — in four questions.',
  icon: '⚡',
  category: 'delivery',
  kind: 'quiz',
  about:
    'Most teams have adopted AI coding tools yet still ship at the same pace, because the tools were bolted onto an unchanged process. This assessment rates where your organization actually sits across four dimensions of AI-native development — idea-to-customer speed, prototype fidelity, who can ship, and org-level impact — and what it takes to reach the next level. Pick the statement that best fits each dimension, or sign in to track your level over time.',
  levels: [
    {
      level: 1,
      name: 'AI-assisted steps',
      summary:
        'AI helps individual steps, but the development process is otherwise unchanged. Planning cycles, hand-offs, and review queues look the same as they did before the tools arrived, so the time from idea to customer has barely moved.',
      advance:
        'Pick one workflow and let AI compress a whole stage, not just keystrokes — e.g. generate a working slice on the real codebase instead of a hand-off document — so the speed-up shows up in delivery, not just in the editor.',
    },
    {
      level: 2,
      name: 'Faster individuals',
      summary:
        'Individuals are noticeably faster with AI, but the gains stop at the person. Sprint cadence, release frequency, and the queue between roles are unchanged, so the organization ships at roughly the old pace.',
      advance:
        'Move the speed-up from the individual to the flow: shrink hand-offs so a faster step actually shortens the cycle, and let non-engineers validate on the real stack instead of waiting for an engineering slot.',
    },
    {
      level: 3,
      name: 'AI-native workflow',
      summary:
        'The workflow itself is built around AI. Ideas become working software on the real codebase without a dedicated engineering sprint, and review and governance have been adapted to the higher output rather than left as the old bottleneck.',
      advance:
        'Open up contribution: let PMs, designers, and QA propose reviewed production changes directly, and make review scale with output so a faster front end does not just refill the review queue.',
    },
    {
      level: 4,
      name: 'Cross-functional delivery',
      summary:
        'Every role contributes directly to production, with engineers reviewing and merging rather than gatekeeping every change. Delivery timelines reflect the new workflow, and you can point to the specific changes that drove the improvement.',
      advance:
        'Run work in parallel: have multiple agents and workstreams advance simultaneously, and harden the review structure so parallel output does not recreate the queue problem you already solved.',
    },
    {
      level: 5,
      name: 'Parallel agentic delivery',
      summary:
        'Multiple agents run in parallel across multiple workstreams, and review and governance scale with the output. Product leaders can place several bets at once, read early signal on each, and steer investment toward what is working without waiting for any one initiative to close.',
      advance:
        'You are operating at the frontier — keep review capacity and governance ahead of agent output, and treat that balance as the thing you continuously tune.',
    },
  ],
  questions: [
    {
      id: 'speed',
      dimension: 'Idea-to-customer speed',
      text: 'How quickly can a raw idea become something a customer can actually use?',
      options: [
        { level: 1, text: 'Ideas run the full PRD → design → sprint-planning → engineering path before anyone can try them — weeks to months from idea to working software.' },
        { level: 2, text: 'Once an idea is prioritized AI speeds the individual steps, but it still waits on engineering capacity to become testable. Timelines are measured in sprints.' },
        { level: 3, text: 'Product or design can stand up a working version on the real codebase without booking an engineering sprint — measured in days.' },
        { level: 4, text: 'Most ideas reach a real, testable version within a day, and the team validates before committing engineering time.' },
        { level: 5, text: 'Several ideas are taken to working versions in parallel within hours, and the team kills or doubles down on each from real signal.' },
      ],
    },
    {
      id: 'fidelity',
      dimension: 'Prototype fidelity',
      text: 'When you validate an idea before building it, what is the prototype actually made of?',
      options: [
        { level: 1, text: 'Static mockups or click-through flows. Feedback is about how things look.' },
        { level: 2, text: 'Placeholder components in a separate tool — the real thing gets rebuilt from scratch when engineering implements it.' },
        { level: 3, text: 'Built on the real stack, but only engineering can set it up and keep it running.' },
        { level: 4, text: 'Built from your actual components and design system; once approved it becomes the starting point for production.' },
        { level: 5, text: 'Prototypes are production-grade from the first pass — validated against real data and constraints, then promoted rather than rebuilt.' },
      ],
    },
    {
      id: 'contributors',
      dimension: 'Who can ship',
      text: 'Who can currently move work forward on the production codebase?',
      options: [
        { level: 1, text: 'Only engineers touch production code — everyone else files tickets and waits.' },
        { level: 2, text: 'Engineers own all production work; PMs and designers review via mockups and comments, then wait for implementation.' },
        { level: 3, text: 'Non-engineers can contribute in separate tools, but engineering rebuilds it for production.' },
        { level: 4, text: 'PMs, designers, and QA contribute directly to production code; engineers review and merge.' },
        { level: 5, text: 'Every role — including agents — opens reviewed changes against production; the limit is review capacity, not who is allowed.' },
      ],
    },
    {
      id: 'impact',
      dimension: 'Org-level impact',
      text: 'What has measurably changed at the org level since you adopted AI development tools?',
      options: [
        { level: 1, text: 'No measurable change in how fast ideas reach customers.' },
        { level: 2, text: 'Individual developers are faster, but sprint velocity and release frequency are unchanged.' },
        { level: 3, text: 'Some teams ship noticeably faster, but the improvement is inconsistent across the org.' },
        { level: 4, text: 'Delivery timelines have shortened, and we can point to the specific workflow changes that drove it.' },
        { level: 5, text: 'Throughput scales with parallel agentic work, and we steer investment from early signal across many simultaneous bets.' },
      ],
    },
  ],
  score(answers) { return scoreQuiz(this, answers); },
};

// ─────────────────────────────────────────────────────────────────────────────
// Ticket Role & Diagnostic Coverage (questionnaire + data mode)
// Part of the Manager AI agent's diagnostic: are the key roles and diagnostics
// actually performed on each ticket before it advances? The data mode scores this
// objectively from the per-ticket audit ledger (ticket_audits).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The telemetry mode's copy — read by `toolDataProviders.ts`, declared here for
 * the same reason as the estimator's above: one place the completeness test looks.
 *
 * The band NAMES are not here. They come from `resultCopy.ts`, so this scorecard
 * cannot drift from every other scorer's idea of what "Level 3" is called.
 */
const TICKET_COVERAGE_COPY = {
  'empty.headline': 'No audited tickets yet',
  'empty.summary': 'Move some tickets through a role-gated board (or apply a kanban template) and check back.',
  'empty.metric': 'Audited tickets',
  'empty.title': 'Apply a kanban template',
  'empty.detail': 'Give each lane a responsible role + required checks so tickets can be audited.',
  'summary.clean': '{pct}% of tickets with required checks passed their audit.',
  'summary.flagged.one': '{pct}% of tickets with required checks passed their audit — {n} flagged for review.',
  'summary.flagged.other': '{pct}% of tickets with required checks passed their audit — {n} flagged for review.',
  'metric.audited': 'Tickets audited',
  'metric.passing': 'Passing coverage',
  'metric.flagged': 'Flagged for review',
  'metric.coverage': 'Avg. required-check coverage',
  'value.percent': '{n}%',
  'rec.flagged.title.one': 'Resolve {n} flagged ticket',
  'rec.flagged.title.other': 'Resolve {n} flagged tickets',
  'rec.flagged.detail': 'Open the Ticket Audit panel to see which required role or diagnostic each flagged ticket is missing, and route it back to the responsible role.',
  'rec.healthy.title': 'Coverage is healthy',
  'rec.healthy.detail': 'Keep required roles + diagnostics attached to your lanes as the board evolves.',
} as const;

export const ticketRoleCoverage: QuestionnaireTool = {
  id: 'ticket-role-coverage',
  name: 'Ticket Role & Diagnostic Coverage',
  tagline: 'Are the right roles and checks performed on every ticket?',
  icon: '✅',
  category: 'governance',
  kind: 'questionnaire',
  about:
    'Audits whether each ticket passed through its required roles (BA, Architect, Developer, Review, QA) and diagnostics before it advanced. The "from your data" mode scores this objectively from the per-ticket audit ledger and lists flagged tickets to fix first.',
  copy: TICKET_COVERAGE_COPY,
  scale: [
    { value: 1, label: 'Never' }, { value: 2, label: 'Rarely' }, { value: 3, label: 'Sometimes' },
    { value: 4, label: 'Usually' }, { value: 5, label: 'Always' },
  ],
  sections: [
    {
      key: 'roles', name: 'Role coverage', description: 'The right people (or agents) touch each ticket.',
      questions: [
        { id: 'role1', text: 'Every ticket is reviewed by an Architect before it is built or tested.' },
        { id: 'role2', text: 'Code review and QA sign-off happen before a ticket is Done.' },
      ],
      recommendations: {
        2: 'Adopt a kanban template that assigns a responsible role to every lane.',
        3: 'Require reviewer sign-off on the review and Done lanes.',
        4: 'Flag tickets that skip a required role and route them back automatically.',
        5: 'Continuously tune role requirements from audit outcomes.',
      },
    },
    {
      key: 'diagnostics', name: 'Diagnostic coverage', description: 'Required checks actually run per ticket.',
      questions: [
        { id: 'diag1', text: 'Required diagnostics (security, architecture, tests) run on the relevant tickets.' },
        { id: 'diag2', text: 'A ticket cannot silently reach Done with unmet required checks.' },
      ],
      recommendations: {
        2: 'Attach required diagnostics to the lanes where they matter.',
        3: 'Turn on the per-ticket audit so gaps are visible.',
        4: 'Gate the Done lane on required diagnostics.',
        5: 'Drive the plan from flagged-ticket trends each week.',
      },
    },
  ],
  score(answers) { return scoreQuestionnaire(this, answers); },
};
