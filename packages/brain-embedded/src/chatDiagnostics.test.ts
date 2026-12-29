/**
 * chatDiagnostics — the "Copy diagnostics" serializer.
 *
 * The report is a SUPPORT artifact: a user pastes it and someone else has to reach the
 * right conclusion from it alone. So these tests assert on the two things that can
 * silently break that: a field quietly going missing (a reader can't tell "not gathered"
 * from "genuinely empty"), and a Signal failing to fire on the state it exists to name.
 *
 * The motivating case is a brand-new free signup with no card — the state that looks
 * exactly like a broken install until the report says otherwise.
 */

import { describe, it, expect } from 'vitest';
import { formatChatDiagnostics, classifyModelFunding, type ChatDiagnosticsData, type ChatDiagnosticsRun } from './chatDiagnostics';
import { parseRoleGateRefusal, ROLE_GATE_REMEDIATION } from './brainTriage';

/** A healthy, fully-gathered chat — each test perturbs only the field under test. */
function baseline(over: Partial<ChatDiagnosticsData> = {}): ChatDiagnosticsData {
  return {
    surface: 'VS Code (VSIX)',
    chatId: 12,
    chatTitle: 'Fix the build',
    projectId: 3,
    projectName: 'Acme',
    selectedProjectId: 3,
    tenantId: 91,
    userId: 'usr_1',
    evermind: { version: 4, mode: 'connected', contributions: 7, pending: 0, lastLearnedAt: '2026-07-18T10:00:00Z' },
    lastLearn: { learned: true, version: 4 },
    agents: [{ agentRef: 'coder', role: 'member' }],
    tickets: [],
    account: {
      plan: 'pro',
      billingStatus: 'active',
      periodStart: '2026-07-01T00:00:00Z',
      resetsAt: '2026-08-01T00:00:00Z',
      meters: [{ key: 'ai_credits', unit: 'credits', used: 1000, limit: 1_000_000, unlimited: false, remaining: 999_000, percentUsed: 0 }],
      model: 'anthropic/claude-opus-4-8',
      modelFunding: 'plan',
      canUsePremiumModels: true,
      planModelCount: 6,
      byoProviders: ['anthropic'],
    },
    ...over,
  };
}

const render = (d: ChatDiagnosticsData) => formatChatDiagnostics(d).join('\n');
/** Only the Signals section — assertions about what the report CONCLUDES. */
const signals = (d: ChatDiagnosticsData) => {
  const text = render(d);
  const i = text.indexOf('### Signals');
  return i === -1 ? '' : text.slice(i);
};

describe('formatChatDiagnostics — linked ticket list cap', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ kind: 'task', ref: String(i), status: 'todo' }));

  it('itemises at most 10 linked tickets, keeps the full count, and names the rest', () => {
    const full = render(baseline({ tickets: many(25) }));
    const out = full.split('### Signals')[0]!;
    expect(out).toContain('Linked tickets (25):');
    expect(out).toContain('task #9 ');
    expect(out).not.toContain('task #10 ');
    expect(out).toContain('  - …and 15 more linked ticket(s)');
  });

  it('prints no overflow line at or under the cap', () => {
    expect(render(baseline({ tickets: many(10) }))).not.toContain('more linked ticket(s)');
  });
});

describe('formatChatDiagnostics — learn version signal', () => {
  it('stays silent when the head moved AHEAD of the learn step — that is the queued learn landing', () => {
    // Observed: "reported v22 · head v23" flagged as a mismatch on a healthy chat. The
    // gate reports the head it evaluated; its own contribution then bumps the head.
    const d = baseline({ evermind: { ...baseline().evermind!, version: 23 }, lastLearn: { learned: true, version: 22 } });
    expect(signals(d)).not.toContain('DIFFERENT projects/heads');
  });

  it('flags a head BEHIND the learn step — impossible for one head', () => {
    const d = baseline({ evermind: { ...baseline().evermind!, version: 3 }, lastLearn: { learned: true, version: 9 } });
    expect(signals(d)).toContain('DIFFERENT projects/heads');
  });
});

describe('formatChatDiagnostics — account block', () => {
  it('states plan, billing, quota and entitlement for a healthy paid tenant', () => {
    const out = render(baseline());
    expect(out).toContain('- Plan: pro · billing active · premium models entitled');
    expect(out).toContain('AI credits: 1,000 / 1,000,000 (0%) · 999,000 left');
    expect(out).toContain('BYO accounts: anthropic');
    // A healthy account must not manufacture alarm.
    expect(signals(baseline())).not.toContain('Free plan');
  });

  it('says so explicitly when the account snapshot could not be gathered', () => {
    // The whole point of the block: "not gathered" must be distinguishable from "empty".
    const out = render(baseline({ account: null }));
    expect(out).toContain('- Plan / usage: not gathered');
  });

  it('reports an unlimited meter as unlimited rather than as a zero allowance', () => {
    const out = render(baseline({
      account: { ...baseline().account!, meters: [{ key: 'cloud_runs', unit: 'runs', used: 2, limit: -1, unlimited: true, remaining: -1, percentUsed: 0 }] },
    }));
    expect(out).toContain('Cloud runs: 2 used (unlimited)');
    // The raw -1 sentinel must never reach the reader as if it were an allowance.
    expect(out.split('\n').find((l) => l.includes('Cloud runs'))).not.toContain('-1');
  });

  it('scales byte meters into human units', () => {
    const out = render(baseline({
      account: { ...baseline().account!, meters: [{ key: 'ingestion', unit: 'bytes', used: 5_242_880, limit: 104_857_600, unlimited: false, remaining: 99_614_720, percentUsed: 5 }] },
    }));
    // regression: one byte format everywhere (2026-12-16)
    expect(out).toContain('Data ingested: 5.0 MB / 100.0 MB (5%) · 95.0 MB left');
  });

  it('records the client build and gateway when the host supplies them', () => {
    const out = render(baseline({ account: { ...baseline().account!, extensionVersion: '2026.7.71', baseUrl: 'https://builderforce.ai' } }));
    expect(out).toContain('- Client: v2026.7.71 → https://builderforce.ai');
  });
});

describe('formatChatDiagnostics — account signals', () => {
  /** THE case this feature exists for: new signup, free plan, no card, nothing connected. */
  const newFreeSignup = baseline({
    account: {
      plan: 'free',
      billingStatus: 'none',
      resetsAt: '2026-08-01T00:00:00Z',
      meters: [{ key: 'ai_credits', unit: 'credits', used: 0, limit: 250_000, unlimited: false, remaining: 250_000, percentUsed: 0 }],
      model: null,
      modelFunding: 'auto',
      canUsePremiumModels: false,
      planModelCount: 3,
      byoProviders: [],
    },
  });

  it('names the free/no-card posture and its three consequences', () => {
    const s = signals(newFreeSignup);
    expect(s).toContain('Free plan with NO payment method on file');
    // It must read as "expected", not as a fault — that is the whole diagnostic value.
    expect(s).toContain('none of this is a fault');
    expect(s).toContain('No bring-your-own provider accounts connected');
  });

  it('warns before the credit allowance runs out, and explains the 402 once it has', () => {
    const near = { ...newFreeSignup.account!, meters: [{ key: 'ai_credits', unit: 'credits', used: 200_000, limit: 250_000, unlimited: false, remaining: 50_000, percentUsed: 80 }] };
    expect(signals(baseline({ account: near }))).toContain('80% used');

    const spent = { ...newFreeSignup.account!, meters: [{ key: 'ai_credits', unit: 'credits', used: 250_000, limit: 250_000, unlimited: false, remaining: 0, percentUsed: 100 }] };
    const s = signals(baseline({ account: spent }));
    expect(s).toContain('EXHAUSTED');
    // Must name the observable symptom, so "it stops mid-answer" is self-explaining.
    expect(s).toContain('ai_credits_exhausted');
  });

  it('stays quiet about quota well below the threshold', () => {
    expect(signals(baseline())).not.toContain('AI credit allowance');
  });

  it('never warns about quota for an unlimited allowance', () => {
    const s = signals(baseline({
      account: { ...baseline().account!, meters: [{ key: 'ai_credits', unit: 'credits', used: 9e9, limit: -1, unlimited: true, remaining: -1, percentUsed: 0 }] },
    }));
    expect(s).not.toContain('AI credit allowance');
  });

  it('keeps local Qwen out of plan funding warnings', () => {
    const model = 'local/webllm/Qwen3-4B-q4f16_1-MLC';
    const modelFunding = classifyModelFunding(model, {});
    expect(modelFunding).toBe('local');
    const report = signals(baseline({
      account: { ...baseline().account!, model, modelFunding, plan: 'free', billingStatus: 'none', canUsePremiumModels: false, byoProviders: [] },
    }));
    expect(report).not.toMatch(/shared free pool|configured premium model|every turn spends/);
  });

  it('flags a premium model picked without premium entitlement', () => {
    const s = signals(baseline({
      account: { ...baseline().account!, model: 'openai/gpt-5', modelFunding: 'premium', canUsePremiumModels: false },
    }));
    expect(s).toContain('The shared plan does not cover the configured premium model "openai/gpt-5"');
    expect(s).not.toMatch(/gateway rejects|falls back to/i);
  });

  it('flags past_due billing as a cause of sudden downgrade', () => {
    expect(signals(baseline({ account: { ...baseline().account!, billingStatus: 'past_due' } }))).toContain('past_due');
  });
});

describe('classifyModelFunding', () => {
  const surface = {
    data: [{ id: 'plan/model-a' }],
    byo: { models: [{ id: 'anthropic/claude-opus-4-8', vendor: 'anthropic' }] },
  };

  it('reports auto when no model is pinned', () => {
    expect(classifyModelFunding(undefined, surface)).toBe('auto');
    expect(classifyModelFunding(null, surface)).toBe('auto');
  });

  it('prefers the tenant\'s own connected account over the plan pool', () => {
    expect(classifyModelFunding('anthropic/claude-opus-4-8', surface)).toBe('byo:anthropic');
  });

  it('reports plan for a pooled model and premium for anything else', () => {
    expect(classifyModelFunding('plan/model-a', surface)).toBe('plan');
    expect(classifyModelFunding('openai/gpt-5', surface)).toBe('premium');
  });

  it('calls a project-Evermind pin what it is, not a metered premium model', () => {
    // It is in no pool, so it used to fall through to `premium` — which on a free plan
    // raised a "plan not entitled to premium" warning about a plan FEATURE.
    expect(classifyModelFunding('project_evermind:12', surface)).toBe('evermind');
  });

  it('regression: classifies the canonical tenant_model: ref as the same purse as the legacy pin', () => {
    expect(classifyModelFunding('tenant_model:reviewer', surface)).toBe('evermind');
  });

  it('does not guess when the model surface has not loaded', () => {
    // A null surface means "unknown", and an unpinned model is still auto — but a pinned
    // model must not be labelled `premium` merely because the pool list is missing.
    expect(classifyModelFunding(undefined, null)).toBe('auto');
  });
});

describe('formatChatDiagnostics — workspace tenant', () => {
  it('prints the workspace tenant beside the token tenant when gathered', () => {
    // The token's OWN tenant and the workspace the UI ACTS AS are decoded separately;
    // when they match the line reads as agreement, not as a finding.
    const out = render(baseline({ tenantId: 1, workspaceTenantId: 1 }));
    expect(out).toContain('- Workspace tenant (selected): #1 (same as the token tenant)');
  });

  it('names a MISMATCH as the cause of a 403 on platform writes', () => {
    // The exact posture behind "Project belongs to a different workspace": the token was
    // minted for one tenant (e.g. a parked re-scope handed back the key tenant's token)
    // while the workspace selection still points at another.
    const out = render(baseline({ tenantId: 14, workspaceTenantId: 1 }));
    expect(out).toContain('- Workspace tenant (selected): #1 — MISMATCH: platform writes will 403 against this workspace');
  });

  it('omits the line when the surface did not gather a workspace tenant', () => {
    // "not gathered" must stay distinguishable from "no selection" — as with role/mode.
    expect(render(baseline()).split('\n').some((l) => l.startsWith('- Workspace tenant'))).toBe(false);
  });
});

describe('chat mode', () => {
  it('states the mode directly under the chat line', () => {
    // The same trace is a healthy answer in `chat` and an unfinished execution in
    // `work` — a report that omits the mode makes those two indistinguishable.
    const lines = formatChatDiagnostics(baseline({ mode: 'work' }));
    const chatLine = lines.findIndex((l) => l.startsWith('- Chat: '));
    expect(lines[chatLine + 1]).toBe('- Mode: work');
  });

  it('omits the line entirely when the surface did not report a mode', () => {
    expect(formatChatDiagnostics(baseline()).some((l) => l.startsWith('- Mode:'))).toBe(false);
  });
});

describe('pending questions', () => {
  it('lists the pending question(s) and raises a Signal when one is outstanding', () => {
    // A run that ended on an ask_user still needs the human — the report must say so,
    // both as a named line and as a Signal, otherwise a finished-looking run reads as
    // done while the user is actually still being asked to decide.
    const out = formatChatDiagnostics(baseline({
      pendingQuestions: [{ text: 'Which slice first?' }],
    })).join('\n');
    expect(out).toMatch(/Questions pending \(1\):/);
    expect(out).toContain('Which slice first?');
    expect(out).toMatch(/1 question\(s\) are PENDING a human answer/);
  });

  it('states plainly when there are none, and omits the line when not gathered', () => {
    expect(formatChatDiagnostics(baseline({ pendingQuestions: [] })).join('\n'))
      .toContain('- Questions pending: none');
    expect(formatChatDiagnostics(baseline()).some((l) => l.startsWith('- Questions pending')))
      .toBe(false);
  });
});

/**
 * WHO is in the chat, and WHAT actually ran.
 *
 * Chat #103 is the motivating capture: three agents invited, seven tickets linked, every
 * code change made by the local session — and a report that printed three uuids and said
 * nothing at all about executions. The reader could not answer "who is on this?" or "did
 * anything run?", which are the first two questions anybody asks.
 */
describe('formatChatDiagnostics — the dispatch pathway', () => {
  const staffed = (over: Partial<ChatDiagnosticsData> = {}): ChatDiagnosticsData => baseline({
    agents: [
      { agentRef: 'd02ff7ee-9cf2-4c44-8558-c89104f6278f', role: 'participant', name: 'Bob' },
      { agentRef: 'manager-t1', role: 'participant', name: 'Manager', builtinKind: 'manager' },
    ],
    tickets: [{ kind: 'task', ref: '2466', label: 'Code change', linkType: 'created', status: 'done' }],
    ...over,
  });

  it('prints the agent NAMES, keeping the ref for the reader who needs it', () => {
    const out = formatChatDiagnostics(staffed()).join('\n');
    expect(out).toContain('Bob [d02ff7ee-9cf2-4c44-8558-c89104f6278f] (participant)');
    // A built-in is marked, because "Manager" could otherwise be an agent somebody named
    // Manager — and those have different remedies when nothing runs.
    expect(out).toContain('Manager [manager-t1] (participant, built-in manager)');
  });

  it('still renders an agent the API could not name', () => {
    const out = formatChatDiagnostics(staffed({ agents: [{ agentRef: 'raw-ref', role: 'participant' }] })).join('\n');
    expect(out).toContain('raw-ref (participant)');
  });

  it('separates "not gathered" from "nothing ran"', () => {
    // These are opposite findings. A surface that did not read the runs must not be able
    // to assert the stronger one by omission.
    expect(formatChatDiagnostics(staffed({ runs: undefined })).join('\n'))
      .toMatch(/Execution history: not gathered/);
    expect(formatChatDiagnostics(staffed({ runs: { linkedRunnableTickets: 3, runs: [], dispatchers: [] } })).join('\n'))
      .toMatch(/ZERO runs against 3 linked runnable ticket\(s\)/);
  });

  it('does not call an empty history a finding when there was nothing to run', () => {
    const out = formatChatDiagnostics(staffed({ runs: { linkedRunnableTickets: 0, runs: [], dispatchers: [] } })).join('\n');
    expect(out).toContain('this snapshot shows zero linked runnable tickets and zero runs');
    expect(out).not.toMatch(/ZERO runs/);
  });

  it('RAISES the staffing gap — agents present, tickets linked, nothing dispatched', () => {
    // The chat #103 signal. Without it the capture reads clean: green tool steps, tickets
    // created, agents listed, and no line saying nobody was ever asked to run anything.
    const out = formatChatDiagnostics(staffed({ runs: { linkedRunnableTickets: 7, runs: [], dispatchers: [] } })).join('\n');
    expect(out).toMatch(/2 agent\(s\) are in this chat \(Bob, Manager\) and ZERO runs have ever been started/);
    expect(out).toMatch(/done by this session itself/);
  });

  it('does NOT raise it when nobody was staffed — that is a different chat', () => {
    const out = formatChatDiagnostics(staffed({
      agents: [],
      runs: { linkedRunnableTickets: 7, runs: [], dispatchers: [] },
    })).join('\n');
    expect(out).not.toMatch(/ZERO runs have ever been started/);
  });

  const run = (over: Partial<ChatDiagnosticsRun> & { executionId: number }): ChatDiagnosticsRun => ({
    taskId: 2466,
    taskTitle: 'Code change',
    agentRef: 'bob-1',
    agentName: 'Bob',
    status: 'completed',
    submittedBy: 'user:22c5fd96',
    source: 'vscode',
    executor: 'container',
    hostId: null,
    hostName: null,
    produced: true,
    errorMessage: null,
    startedAt: null,
    completedAt: '2026-09-21T03:59:00.000Z',
    createdAt: '2026-09-21T03:45:34.121Z',
    ...over,
  });

  it('lists each run with who ran it and which pathway started it', () => {
    const out = formatChatDiagnostics(staffed({
      runs: { linkedRunnableTickets: 2, runs: [run({ executionId: 91 })], dispatchers: ['user:22c5fd96'], executors: ['container'] },
    })).join('\n');
    expect(out).toContain('run #91 · Bob · #2466 "Code change" · completed');
    expect(out).toContain('by user:22c5fd96 via vscode');
    // The gloss rides ALONGSIDE the raw label, never replacing it.
    expect(out).toContain('user:22c5fd96 (a human pressed Run)');
  });

  it('names a conversation whose runs all came from somewhere else', () => {
    const out = formatChatDiagnostics(staffed({
      runs: {
        linkedRunnableTickets: 2,
        runs: [run({ executionId: 92, submittedBy: 'system:lane-auto' })],
        dispatchers: ['system:lane-auto'],
      },
    })).join('\n');
    expect(out).toContain('system:lane-auto (board autonomy, not this conversation)');
    expect(out).toMatch(/none by a person pressing Run/);
  });

  it('glosses the auto-exec dispatcher instead of calling it unrecognised', () => {
    const out = formatChatDiagnostics(staffed({
      runs: {
        linkedRunnableTickets: 2,
        runs: [run({ executionId: 32230, submittedBy: 'system:auto-exec:producer:developer' })],
        dispatchers: ['system:auto-exec:producer:developer'],
      },
    })).join('\n');
    expect(out).toContain('system:auto-exec:producer:developer (board autonomy, producing as developer)');
    expect(out).not.toContain('unrecognised dispatcher');
  });

  it('names the linked tickets that keep the session percent below 100', () => {
    const out = formatChatDiagnostics(staffed({
      tickets: [
        { kind: 'task', ref: '2520', label: 'Offline toast', status: 'done' },
        { kind: 'spec', ref: '400b7152', label: 'Advisor platform', status: 'draft' },
        { kind: 'epic', ref: '2545', label: 'Build Advisor platform', status: 'in_progress' },
        { kind: 'roadmap', ref: '69584c3f', label: 'Advisor platform', status: 'planned' },
        { kind: 'gap', ref: '5233', label: 'A1 reservation', status: 'in_progress' },
      ],
    })).join('\n');
    expect(out).toMatch(/4 linked ticket\(s\) are still open/);
    expect(out).toContain('Still open: spec #400b7152 "Advisor platform" (draft)');
    expect(out).toContain('Still open: epic #2545 "Build Advisor platform" (in_progress)');
    expect(out).toContain('Still open: roadmap #69584c3f "Advisor platform" (planned)');
    expect(out).toContain('Still open: gap #5233 "A1 reservation" (in_progress)');
    expect(out).not.toContain('Still open: task #2520');
    expect(out).toMatch(/must not be flipped to done/);
  });

  it('flags a COMPLETED run that shipped nothing', () => {
    // A green run that left no commit, PR, merge or lane move is not progress, and every
    // surface that prints only the status reads it as success.
    const out = formatChatDiagnostics(staffed({
      runs: {
        linkedRunnableTickets: 2,
        runs: [run({ executionId: 93, produced: false })],
        dispatchers: ['user:22c5fd96'],
      },
    })).join('\n');
    expect(out).toContain('produced NOTHING');
    expect(out).toMatch(/1 run\(s\) on this chat COMPLETED without producing anything/);
  });

  it('caps the listing rather than pasting a hundred runs into a support report', () => {
    const many = Array.from({ length: 14 }, (_, i) => run({ executionId: 200 + i }));
    const out = formatChatDiagnostics(staffed({
      runs: { linkedRunnableTickets: 2, runs: many, dispatchers: ['user:22c5fd96'] },
    })).join('\n');
    expect(out).toContain('run #209');
    expect(out).not.toContain('run #210');
    expect(out).toContain('and 4 earlier run(s) not listed');
  });
});

describe('formatChatDiagnostics — WHERE the work ran', () => {
  /**
   * "A run happened" does not say what the run could DO. `durable` is not a smaller
   * container: it has no shell, so it edits over the git API and never compiled,
   * type-checked or tested a line of what it wrote. From the transcript the two are
   * indistinguishable, and the first person to notice is whoever pulls the branch.
   */
  const base = (): ChatDiagnosticsData => ({
    chatId: 103,
    agents: [{ agentRef: 'bob-1', role: 'participant', name: 'Bob' }],
    tickets: [],
  });
  const aRun = (over: Partial<ChatDiagnosticsRun> & { executionId: number }): ChatDiagnosticsRun => ({
    taskId: 2466, taskTitle: 'Code change', agentRef: 'bob-1', agentName: 'Bob',
    status: 'completed', submittedBy: 'user:1', source: 'vscode',
    executor: 'durable', hostId: null, hostName: null, produced: true,
    errorMessage: null, startedAt: null, completedAt: null, createdAt: '2026-09-21T03:45:34.121Z',
    ...over,
  });

  it('names the executor on every run line and summarises the set', () => {
    const out = formatChatDiagnostics({
      ...base(),
      runs: {
        linkedRunnableTickets: 2,
        runs: [aRun({ executionId: 91, executor: 'container' }), aRun({ executionId: 92 })],
        dispatchers: ['user:1'],
        executors: ['container', 'durable'],
      },
    }).join('\n');
    expect(out).toContain('run #91 · Bob · #2466 "Code change" · completed · produced output · on container');
    expect(out).toContain('· on durable');
    // The summary spells out the CAPABILITY difference, because 'durable' vs 'container'
    // tells a reader nothing on its own.
    expect(out).toMatch(/ran on: container \(real shell \+ local clone/);
    expect(out).toMatch(/durable \(serverless, NO shell/);
  });

  it('names the on-prem MACHINE when the run went to one', () => {
    const out = formatChatDiagnostics({
      ...base(),
      runs: {
        linkedRunnableTickets: 1,
        runs: [aRun({ executionId: 93, executor: null, hostId: 7, hostName: 'studio-mac-mini' })],
        dispatchers: ['user:1'],
        executors: ['on-prem'],
      },
    }).join('\n');
    expect(out).toContain('on on-prem "studio-mac-mini"');
    // A host run has a shell, so it must NOT trip the shell-less warning.
    expect(out).not.toMatch(/WITHOUT a sandbox shell/);
  });

  it('WARNS when every run had no sandbox shell, and points at the run timeline', () => {
    const out = formatChatDiagnostics({
      ...base(),
      account: { plan: 'free', billingStatus: 'none' },
      runs: {
        linkedRunnableTickets: 2,
        runs: [aRun({ executionId: 94, sandbox: 'none' }), aRun({ executionId: 95, sandbox: 'none' })],
        dispatchers: ['user:1'],
        executors: ['durable'],
      },
    }).join('\n');
    expect(out).toMatch(/All 2 run\(s\) on this chat ran WITHOUT a sandbox shell/);
    expect(out).toMatch(/runtime\.sandbox event says why/);
    expect(out).toContain('run #94');
    expect(out).toContain('(sandbox: none)');
  });

  it('does not warn when the run had a sandbox, on any plan', () => {
    const out = formatChatDiagnostics({
      ...base(),
      account: { plan: 'free', billingStatus: 'none' },
      runs: {
        linkedRunnableTickets: 1,
        runs: [aRun({ executionId: 96, sandbox: 'container' })],
        dispatchers: ['user:1'],
        executors: ['durable'],
      },
    }).join('\n');
    expect(out).not.toMatch(/WITHOUT a sandbox shell/);
    expect(out).toContain('(sandbox: container)');
  });

  it('still reads a run from before the sandbox stamp by its executor', () => {
    const out = formatChatDiagnostics({
      ...base(),
      runs: {
        linkedRunnableTickets: 1,
        runs: [aRun({ executionId: 98, executor: 'durable' })],
        dispatchers: ['user:1'],
        executors: ['durable'],
      },
    }).join('\n');
    expect(out).toMatch(/ran WITHOUT a sandbox shell/);
  });

  it('is honest when no run recorded where it ran', () => {
    const out = formatChatDiagnostics({
      ...base(),
      runs: {
        linkedRunnableTickets: 1,
        runs: [aRun({ executionId: 97, executor: null })],
        dispatchers: ['user:1'],
        executors: ['unknown'],
      },
    }).join('\n');
    expect(out).toMatch(/No run on this chat recorded WHERE it executed/);
    // ...and it must NOT claim they were shell-less, which is a different, stronger claim.
    expect(out).not.toMatch(/WITHOUT a sandbox shell/);
  });

  it('prints this chat dollar rollup when the host passed one, and says so when it did not', () => {
    const withSpend = formatChatDiagnostics({
      ...base(),
      spend: {
        spend: { platformUsd: 1.25, yourKeyUsd: 0, totalUsd: 1.25, promptTokens: 90000, completionTokens: 3000, requests: 12, unpricedTokens: 0 },
        saved: null,
      },
    }).join('\n');
    expect(withSpend).toContain("This chat's cost:");
    expect(withSpend).toContain('$1.25');
    expect(withSpend).toContain('90,000 prompt');
    const without = formatChatDiagnostics(base()).join('\n');
    expect(without).toMatch(/not on this chat row/);
  });
});

/**
 * The caller's WORKSPACE ROLE. A run whose every mutating built-in tool came back HTTP
 * 403 ("requires at least the 'developer' role (caller has 'contributor')") used to read
 * as an unexplained refusal — the report named the failed step but not the gate that
 * produced it, nor what would clear it.
 */
describe('formatChatDiagnostics — workspace role', () => {
  it('states the role directly under the tenant/user line when the surface knows it', () => {
    const lines = formatChatDiagnostics(baseline({ role: 'contributor' }));
    const tenantLine = lines.findIndex((l) => l.startsWith('- Tenant: '));
    expect(lines[tenantLine + 1]).toBe('- Workspace role: contributor');
  });

  it('omits the line when the role is unknown — "not gathered" must never read as "no role"', () => {
    for (const role of [null, undefined, ''] as Array<string | null | undefined>) {
      expect(formatChatDiagnostics(baseline({ role })).some((l) => l.startsWith('- Workspace role:'))).toBe(false);
    }
  });
});

describe('parseRoleGateRefusal', () => {
  const serverMessage =
    "'tasks.create' changes workspace data and requires at least the 'developer' role (caller has 'contributor')";

  it('extracts both roles from the exact BuiltinToolForbiddenError message', () => {
    expect(parseRoleGateRefusal(serverMessage)).toEqual({ requiredRole: 'developer', callerRole: 'contributor' });
  });

  it('still parses when the message arrives wrapped in HTTP and error framing', () => {
    expect(parseRoleGateRefusal(`HTTP 403 — ${serverMessage} [forbidden]`)).toEqual({ requiredRole: 'developer', callerRole: 'contributor' });
  });

  it('returns nulls for unrelated messages — a parser that guesses manufactures causes', () => {
    expect(parseRoleGateRefusal('attachment not found')).toEqual({ requiredRole: null, callerRole: null });
    expect(parseRoleGateRefusal('The user must be a member of the workspace')).toEqual({ requiredRole: null, callerRole: null });
    expect(parseRoleGateRefusal(null)).toEqual({ requiredRole: null, callerRole: null });
    expect(parseRoleGateRefusal(undefined)).toEqual({ requiredRole: null, callerRole: null });
  });

  it('carries the remediation the report renders for a gated step', () => {
    expect(ROLE_GATE_REMEDIATION).toBe('Re-select the workspace or ask a manager to raise your role.');
  });
});
