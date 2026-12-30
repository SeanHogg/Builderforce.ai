import { type QuestionnaireTool, scoreQuestionnaire } from './toolTypes.js';
// ─────────────────────────────────────────────────────────────────────────────
// COBIT Governance Readiness (questionnaire)
// ─────────────────────────────────────────────────────────────────────────────

export const cobitGovernance: QuestionnaireTool = {
  id: 'cobit-governance',
  name: 'COBIT Governance Readiness',
  tagline: 'Rate your IT governance against COBIT’s core objectives.',
  icon: '🏛️',
  category: 'governance',
  kind: 'questionnaire',
  about:
    'A COBIT-flavored assessment of how well your organization governs and manages IT: evaluate-direct-monitor, risk, resourcing, performance, and compliance. Rate each statement 1 (never) to 5 (optimized) for a maturity level and a prioritized improvement plan.',
  scale: [
    { value: 1, label: 'Initial' }, { value: 2, label: 'Managed' }, { value: 3, label: 'Defined' },
    { value: 4, label: 'Quantified' }, { value: 5, label: 'Optimizing' },
  ],
  sections: [
    {
      key: 'edm', name: 'Govern (Evaluate, Direct, Monitor)', description: 'Governance framework, decision rights, and oversight.',
      questions: [
        { id: 'edm1', text: 'There is a clear governance framework with defined decision rights for technology investments.' },
        { id: 'edm2', text: 'Leadership sets direction and reviews whether technology delivers the intended value.' },
        { id: 'edm3', text: 'Governance and management responsibilities are separated and both are accountable.' },
      ],
      recommendations: {
        2: 'Define decision rights and an owner for technology governance — who decides what, and who is accountable.',
        3: 'Document the governance framework and apply it consistently to every significant investment.',
        4: 'Review value delivery against targets each period and adjust direction from the evidence.',
        5: 'Continuously refine governance from outcome data and benchmark against peers.',
      },
    },
    {
      key: 'risk', name: 'Risk Management (APO12)', description: 'Identifying, assessing, and mitigating IT risk.',
      questions: [
        { id: 'risk1', text: 'IT and security risks are identified and recorded in a maintained risk register.' },
        { id: 'risk2', text: 'Risks have owners and mitigation plans that are actually tracked to closure.' },
        { id: 'risk3', text: 'Risk appetite is defined and decisions are made within it.' },
      ],
      recommendations: {
        2: 'Start a risk register and capture your top technology and security risks with owners.',
        3: 'Standardize how risks are assessed and mitigated across teams, not ad hoc per project.',
        4: 'Quantify risk exposure and track mitigation effectiveness against your risk appetite.',
        5: 'Use leading indicators to act on risk before it materializes; continuously tune appetite.',
      },
    },
    {
      key: 'resource', name: 'Resource Optimization (APO07)', description: 'Skills, capacity, and vendor management.',
      questions: [
        { id: 'res1', text: 'We know our team’s skills and capacity and plan work against them.' },
        { id: 'res2', text: 'Key-person risk is managed — no critical capability depends on one individual.' },
        { id: 'res3', text: 'Vendors and external resources (including AI agents) are managed and measured.' },
      ],
      recommendations: {
        2: 'Capture team skills and capacity so work can be planned against reality, not hope.',
        3: 'Standardize resource and vendor management; reduce key-person risk with documentation and cross-training.',
        4: 'Manage capacity and vendor performance with metrics and targets.',
        5: 'Optimize the human + agent workforce mix continuously from performance and cost data.',
      },
    },
    {
      key: 'performance', name: 'Performance & Compliance (MEA)', description: 'Monitoring, evaluation, and assurance.',
      questions: [
        { id: 'mea1', text: 'IT performance is measured against goals and reported to leadership.' },
        { id: 'mea2', text: 'Controls are monitored and significant actions leave an audit trail.' },
        { id: 'mea3', text: 'We can produce compliance evidence on demand without a fire drill.' },
      ],
      recommendations: {
        2: 'Define a few key performance metrics and start reporting them to leadership.',
        3: 'Standardize monitoring and ensure significant actions are auditable by default.',
        4: 'Manage performance and control effectiveness against targets each period.',
        5: 'Generate compliance evidence on demand and continuously tighten controls from findings.',
      },
    },
  ],
  score(answers) { return scoreQuestionnaire(this, answers); },
};

// ─────────────────────────────────────────────────────────────────────────────
// Delivery Risk Audit (questionnaire)
// ─────────────────────────────────────────────────────────────────────────────

export const deliveryRisk: QuestionnaireTool = {
  id: 'delivery-risk',
  name: 'Delivery Risk Audit',
  tagline: 'Find the weakest links in how your team ships software.',
  icon: '🧭',
  category: 'quality',
  kind: 'questionnaire',
  about:
    'A fast audit of delivery health across requirements, testing, deployment, flow, and incident response. Rate each statement 1 (never) to 5 (always) to surface where delivery risk concentrates and what to fix first.',
  scale: [
    { value: 1, label: 'Never' }, { value: 2, label: 'Rarely' }, { value: 3, label: 'Sometimes' },
    { value: 4, label: 'Usually' }, { value: 5, label: 'Always' },
  ],
  sections: [
    {
      key: 'requirements', name: 'Requirements', description: 'Clarity and readiness of work before it starts.',
      questions: [
        { id: 'req1', text: 'Work items have clear acceptance criteria before they are picked up.' },
        { id: 'req2', text: 'Scope is agreed up front and changes are managed, not silent.' },
      ],
      recommendations: {
        2: 'Adopt a definition-of-ready so nothing starts without clear acceptance criteria.',
        3: 'Standardize requirements grooming across teams.',
        4: 'Track requirement churn and rework caused by unclear scope.',
        5: 'Continuously improve upstream clarity from delivery feedback.',
      },
    },
    {
      key: 'testing', name: 'Testing', description: 'Automated verification and coverage.',
      questions: [
        { id: 'test1', text: 'Changes are covered by automated tests that run on every commit.' },
        { id: 'test2', text: 'Critical paths are protected by tests, not just manual checks.' },
      ],
      recommendations: {
        2: 'Add CI that runs tests on every change and blocks merges on red.',
        3: 'Set a coverage bar for critical paths and enforce it.',
        4: 'Measure CI pass rate and escaped defects as managed metrics.',
        5: 'Route detected defects to a fix automatically and track quality per change.',
      },
    },
    {
      key: 'deployment', name: 'Deployment', description: 'Release automation and recoverability.',
      questions: [
        { id: 'dep1', text: 'Deployments are automated and repeatable, not manual.' },
        { id: 'dep2', text: 'A bad release can be rolled back quickly and safely.' },
      ],
      recommendations: {
        2: 'Automate the deployment so releases are repeatable.',
        3: 'Standardize the pipeline across projects and add one-click rollback.',
        4: 'Track deploy frequency and failure rate; gate on them.',
        5: 'Use progressive delivery and continuously tune the release process.',
      },
    },
    {
      key: 'flow', name: 'Flow & Incidents', description: 'Work-in-progress discipline and incident response.',
      questions: [
        { id: 'flow1', text: 'The team limits work-in-progress and finishes before starting more.' },
        { id: 'flow2', text: 'Incidents are reviewed blamelessly and the fixes actually land.' },
      ],
      recommendations: {
        2: 'Make work visible on one board and cap work-in-progress.',
        3: 'Standardize flow and run blameless incident reviews.',
        4: 'Measure cycle time and incident recurrence; act on regressions.',
        5: 'Continuously optimize flow and prevention from the data.',
      },
    },
  ],
  score(answers) { return scoreQuestionnaire(this, answers); },
};

// ─────────────────────────────────────────────────────────────────────────────
// Incident & SRE Readiness (questionnaire)
// ─────────────────────────────────────────────────────────────────────────────

export const incidentReadiness: QuestionnaireTool = {
  id: 'incident-readiness',
  name: 'Incident & SRE Readiness',
  tagline: 'How ready are you when production breaks?',
  icon: '🚨',
  category: 'quality',
  kind: 'questionnaire',
  about:
    'An SRE-style audit of how your team detects, responds to, recovers from, and learns from incidents. Rate each statement 1 (never) to 5 (always) to see where your operational resilience is weakest and what to shore up first.',
  scale: [
    { value: 1, label: 'Never' }, { value: 2, label: 'Rarely' }, { value: 3, label: 'Sometimes' },
    { value: 4, label: 'Usually' }, { value: 5, label: 'Always' },
  ],
  sections: [
    {
      key: 'detection', name: 'Detection', description: 'Knowing something is wrong — fast.',
      questions: [
        { id: 'det1', text: 'Monitoring and alerting catch problems before customers report them.' },
        { id: 'det2', text: 'Alerts are actionable and rarely ignored as noise.' },
      ],
      recommendations: {
        2: 'Add basic health checks and alerting on the signals that matter so failures are detected at all.',
        3: 'Tune alerts to reduce noise and define clear ownership for each.',
        4: 'Track alert precision and mean-time-to-detect as managed metrics.',
        5: 'Use SLOs and error budgets to drive what you alert on; continuously refine.',
      },
    },
    {
      key: 'response', name: 'Response', description: 'Mobilizing and coordinating a fix.',
      questions: [
        { id: 'res1', text: 'There is a clear on-call rotation and an incident commander role.' },
        { id: 'res2', text: 'Runbooks exist for the most likely failures and are actually used.' },
      ],
      recommendations: {
        2: 'Establish an on-call rotation so someone always owns production.',
        3: 'Write runbooks for your top failure modes and standardize incident roles.',
        4: 'Drill incident response and measure time-to-acknowledge / time-to-mitigate.',
        5: 'Automate common mitigations and continuously improve response from drills.',
      },
    },
    {
      key: 'recovery', name: 'Recovery', description: 'Restoring service and containing blast radius.',
      questions: [
        { id: 'rec1', text: 'A bad change can be rolled back or flagged off quickly.' },
        { id: 'rec2', text: 'Backups and failover are tested, not just assumed to work.' },
      ],
      recommendations: {
        2: 'Make rollback possible and verify backups can actually be restored.',
        3: 'Standardize rollback / feature-flag kill switches across services.',
        4: 'Measure time-to-restore (MTTR) and drive it down with automation.',
        5: 'Use progressive delivery and automated recovery to keep MTTR minimal.',
      },
    },
    {
      key: 'learning', name: 'Learning', description: 'Turning incidents into prevention.',
      questions: [
        { id: 'lrn1', text: 'Incidents get blameless postmortems with concrete action items.' },
        { id: 'lrn2', text: 'Postmortem action items actually get done and reduce recurrence.' },
      ],
      recommendations: {
        2: 'Run a blameless postmortem after every significant incident.',
        3: 'Track postmortem action items to completion, not just to a document.',
        4: 'Measure incident recurrence and the close rate of action items.',
        5: 'Feed prevention back into design and continuously cut repeat incidents.',
      },
    },
  ],
  score(answers) { return scoreQuestionnaire(this, answers); },
};

// ─────────────────────────────────────────────────────────────────────────────
// Security Posture Self-Check (questionnaire)
// ─────────────────────────────────────────────────────────────────────────────

export const securityPosture: QuestionnaireTool = {
  id: 'security-posture',
  name: 'Security Posture Self-Check',
  tagline: 'Rate your application & operational security hygiene.',
  icon: '🔐',
  category: 'governance',
  kind: 'questionnaire',
  about:
    'A fast self-check of security hygiene across access control, secrets management, dependency/supply-chain risk, and monitoring & response. Rate each statement 1 (never) to 5 (always) for a posture score and a prioritized hardening plan.',
  scale: [
    { value: 1, label: 'Never' }, { value: 2, label: 'Rarely' }, { value: 3, label: 'Sometimes' },
    { value: 4, label: 'Usually' }, { value: 5, label: 'Always' },
  ],
  sections: [
    {
      key: 'access', name: 'Access Control', description: 'Who can do what, and least privilege.',
      questions: [
        { id: 'acc1', text: 'Access follows least privilege and is reviewed periodically.' },
        { id: 'acc2', text: 'MFA is enforced for all privileged and production access.' },
      ],
      recommendations: {
        2: 'Enforce MFA and remove standing admin access you don’t need.',
        3: 'Standardize role-based access and run periodic access reviews.',
        4: 'Measure access-review coverage and time-to-revoke on offboarding.',
        5: 'Move toward just-in-time, auditable access for privileged actions.',
      },
    },
    {
      key: 'secrets', name: 'Secrets & Data', description: 'Protecting credentials and sensitive data.',
      questions: [
        { id: 'sec1', text: 'Secrets live in a vault/manager, never in code or plain config.' },
        { id: 'sec2', text: 'Sensitive data is encrypted at rest and in transit.' },
      ],
      recommendations: {
        2: 'Get secrets out of source control and into a secrets manager now.',
        3: 'Standardize secret rotation and encryption across services.',
        4: 'Scan for leaked secrets continuously and measure exposure time.',
        5: 'Automate short-lived credentials and continuous secret hygiene.',
      },
    },
    {
      key: 'dependencies', name: 'Supply Chain', description: 'Third-party and dependency risk.',
      questions: [
        { id: 'dep1', text: 'Dependencies are scanned for known vulnerabilities and patched promptly.' },
        { id: 'dep2', text: 'Builds are reproducible and artifacts are integrity-checked.' },
      ],
      recommendations: {
        2: 'Turn on dependency vulnerability scanning and patch criticals fast.',
        3: 'Standardize patch SLAs and pin/verify your build dependencies.',
        4: 'Track mean-time-to-patch and known-vulnerability exposure.',
        5: 'Adopt SBOMs and signed, reproducible builds across the org.',
      },
    },
    {
      key: 'monitoring', name: 'Monitoring & Response', description: 'Detecting and handling security events.',
      questions: [
        { id: 'mon1', text: 'Security-relevant events are logged and monitored.' },
        { id: 'mon2', text: 'There is a tested plan for responding to a breach.' },
      ],
      recommendations: {
        2: 'Centralize security logging and define a basic incident response plan.',
        3: 'Standardize detection rules and rehearse the breach playbook.',
        4: 'Measure detection coverage and response time for security events.',
        5: 'Continuously test (red-team/tabletop) and improve detection & response.',
      },
    },
  ],
  score(answers) { return scoreQuestionnaire(this, answers); },
};
