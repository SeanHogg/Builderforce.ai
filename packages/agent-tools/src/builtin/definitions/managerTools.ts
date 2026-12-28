import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const managerTools = named({
  'autonomy.wiring_audit': {
    description: 'DIAGNOSE THE AUTONOMY MACHINERY for this workspace: "can work actually complete on its own?", as opposed to "did it". Asserts mechanism invariants and returns each as pass/fail/unknown with the numbers it judged on and a concrete remedy — is the sign-off loop closed (has ANY role ever signed off), are required slots satisfiable, do PR merges converge (a huge sync-to-merge ratio is a livelock), do completed runs advance the participation manifest, does every gating lane have a resolvable approver, do in-review tickets have the deliverable their type implies, does autonomy reach a terminal lane, is there exactly one board per project, were autonomous merges verified by a green build. `canCompleteAutonomously: false` means at least one CRITICAL invariant is violated, so work CANNOT finish unattended regardless of how healthy throughput looks. Start here when tickets are stuck, when nothing reaches Done, or before trusting any autonomy metric. `unknown` means the check could not be evaluated — it is NOT a pass.',
    parameters: obj({}, []),
    mutates: false,
  },
  'autonomy.summary': {
    description: 'AUTONOMY OUTCOMES for the workspace over a window (default 30 days), bucketed by WHO opened each ticket (agent / human / system / manager_card / unknown): how many were created, ever got a run dispatched, were moved a lane by autonomy, reached a terminal lane, and reached it with ZERO human lane moves (fullyAutonomous). Also returns the stall-gate ranking — which gate (no_agent, human_gate, run_cap_exhausted, cooldown_active, …) is holding the most tickets — plus the autonomous-vs-human lane-hop split. Retroactive: it reads history already recorded, so it reports on past tickets too. Pair it with autonomy.wiring_audit — this says WHETHER autonomy worked, that says WHETHER IT CAN.',
    parameters: obj({ days: N, projectId: N }, []),
    mutates: false,
  },
  'manager.stalled_tickets': {
    description: 'THE STUCK-TICKET REGISTER the AI Manager maintains: which tickets have STOPPED MOVING right now, the diagnosed cause of each (never_started, unassigned, capability_gap, human_gate, failure_breaker, missing_deliverable, build_failed, awaiting_signoff, pr_conflict, pr_unreconciled, merge_withheld, blocked), the remedy the manager applied, and — the load-bearing field — how many consecutive attempts of that remedy FAILED to move the ticket. A row whose remedy is "escalate_human" is one the manager has given up on: its own fix provably did not work, so a person is needed. `byCause` ranks what is holding up the most work. Use this to answer "what is stuck and what is being done about it?", and prefer it over counting tickets yourself — the register already grades whether each fix worked. Pair with autonomy.wiring_audit (can autonomy work at all) and tickets.lifecycle (why THIS one ticket is stuck).',
    parameters: obj({ projectId: N }, []),
    mutates: false,
  },
  'manager.digest': {
    description: 'WHAT YOU AND THE TEAM ACCOMPLISHED TODAY for one project — the answer to "what got done?" and the evidence for "why not?". Returns, for the reader\'s local day AND the day before it (so a zero is legible as quiet vs stopped): tickets finished and opened, pull requests merged and opened, agent runs completed and failed, forward/backward lane moves split by human vs agent, the manager\'s own passes and decisions by type, the concrete tickets that closed with their owners, the top contributors (people and agents, counted separately — finished tickets, completed runs and lane moves are different units and must NOT be summed), and what has been escalated to a human. Pass `tzOffsetMinutes` (minutes to ADD to UTC, i.e. -getTimezoneOffset()) so "today" is the reader\'s day; omit it and the window is UTC. Use this FIRST when asked what happened today, and quote its numbers rather than counting tickets yourself.',
    parameters: obj({ projectId: N, tzOffsetMinutes: N }, ['projectId']),
    mutates: false,
  },
  'manager.census': {
    description: 'THE FULL-COVERAGE STALL CENSUS for one project: every non-terminal ticket classified by what is holding it up, plus the SYSTEMIC findings the manager raised (a cause it judged one platform defect wearing many costumes, with the ticket it filed). Prefer this over manager.stalled_tickets when asked "what is holding work up?" — that register is bounded by what deep triage has had budget to diagnose, so its own cause ranking is a SAMPLE: measured on one workspace, 755 tickets were stalled while the register held 44 rows and named the wrong top cause. `deepDiagnosed` states how much of the census has been confirmed in depth; never present the rest as certain.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'manager.decisions': {
    description: 'THE MANAGER\'S OWN DECISION FEED for one project, newest first — every action it journalled (prioritize, schedule, assign, score_value, dispatch, sync_pr, merge_pr, merge_failed, pr_conflict, merge_blocked, flag, coordinate, triage, escalate, systemic) with the ticket it was about and the reason it recorded. This is the manager\'s work log: cite it when accounting for what you did, and read it before claiming a decision you cannot point at. An EMPTY feed for a period is itself the answer — it means no pass ran or every pass was a no-op.',
    parameters: obj({ projectId: N, limit: N }, ['projectId']),
    mutates: false,
  },
  'manager.policy': {
    description: 'WHAT THE AI MANAGER IS PERMITTED TO DO on one project, and whether its autonomy is running at all. Returns the effective three-tier policy (managing enabled? auto-score value / auto-rank / auto-schedule / auto-assign? PR merge policy and whether merge authority is GRANTED or WITHHELD? does completion require a human sign-off?), the project\'s SHIP POLICY (`shipPolicy.local` = what a VS Code run does with finished work, from shipMode; `shipPolicy.cloud` = a cloud run opens a PR and when the merge sweep merges it), who is designated as the manager and its type, the standing coaching directives it must honor, and the workspace autonomy health (`tokenBlocked` = the cron sweeps and the autonomous executor are SKIPPING this workspace because its token budget is exhausted, so only a manual "Run manager now" does anything). Read this BEFORE explaining an outcome: the honest answer to "why did nothing merge / nothing get assigned / nothing run?" is very often a permission that was withheld or an autonomy that was paused, not a failure to try.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'manager.enable': {
    description: 'ENABLE THE AI MANAGER for a project so it can autonomously dispatch agents, assign tickets, and manage the board. This is the switch that turns on agent execution — while it is off, no autonomous runs are dispatched regardless of ticket state. To turn it off use manager.disable; to tune it use manager.configure.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: true,
  },
  'manager.disable': {
    description: 'DISABLE THE AI MANAGER for a project, stopping all autonomous agent dispatch, auto-assignment, and board management.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: true,
  },
  'manager.configure': {
    mutates: true,
  },
  'tickets.lifecycle': {
    description: 'THE CHAIN OF CUSTODY for ONE ticket: every lifecycle event in order — created, auto-run decision (dispatched or the exact gate that declined it), run started/completed/failed, each lane move with who moved it — where every event names the source table it was read from, so it is evidence rather than narration. Plus a verdict: autonomous vs human lane hops, runs dispatched/completed/failed, whether it reached a terminal lane, whether it is stalled and the LIVE gate holding it right now. Use this to answer "why is THIS ticket stuck?" and to tell an agent-driven ticket from a human-driven one.',
    parameters: obj({ taskId: N }, ['taskId']),
    mutates: false,
  },
});
