/**
 * The Signals section of the "Copy diagnostics" report (split out of `chatDiagnostics.ts`): the actionable
 * "why isn't this working?" causes derived from the raw facts.
 */
import { workspaceParkSignal } from './workspaceParkDiagnostics';
import type { ChatDiagnosticsData } from './chatDiagnosticsTypes';
import { allowanceState, tokenMeter } from './chatDiagnosticsAccount';
import { runHasShell } from './chatDiagnosticsRuns';

export function fmtProject(id: number | null | undefined, name?: string | null): string {
  if (id == null) return 'none';
  return name ? `${name} (#${id})` : `#${id}`;
}

/**
 * Compute the actionable "why isn't this working?" signals from the raw facts, so the
 * report NAMES the likely cause instead of leaving the reader to correlate numbers.
 * Ordered most-actionable first. Returns [] when nothing is obviously wrong.
 */
const TASK_TERMINAL = new Set(['done', 'completed', 'archived', 'cancelled', 'canceled']);
const CEREMONY_TERMINAL = new Set(['completed', 'done', 'closed', 'cancelled', 'canceled', 'archived']);

/**
 * A linked ticket the session percent still owes. Terminal vocabulary is the
 * one each kind actually uses — a spec is `complete`, a roadmap is `shipped`,
 * a task/gap/epic is `done`. Unknown status is not treated as open.
 */
function linkedTicketIsOpen(ticket: { kind: string; status?: string }): boolean {
  const status = ticket.status?.trim().toLowerCase();
  if (!status) return false;
  switch (ticket.kind) {
    case 'spec':
      return status !== 'complete';
    case 'roadmap':
      return status !== 'shipped';
    case 'task':
    case 'gap':
    case 'epic':
      return !TASK_TERMINAL.has(status);
    case 'retro':
    case 'poker':
      return !CEREMONY_TERMINAL.has(status);
    default:
      return false;
  }
}

export function diagnosticsSignals(d: ChatDiagnosticsData): string[] {
  const out: string[] = [];
  const ev = d.evermind;

  // A parked workspace is why identity, the tool catalog and every run fail: named FIRST.
  if (d.workspacePark) out.push(workspaceParkSignal(d.workspacePark));

  // #1 real cause: the chat isn't bound to a project (the learn gate keys on the
  // CHAT's projectId, not the panel's selected project).
  if (d.projectId == null || d.lastLearn?.reason === 'not-attached') {
    // Two DIFFERENT faults present as one line unless the selected project is named:
    // nothing to adopt (the user has no project selected at all) vs. a broken adopt (a
    // project IS selected and the chat still came up unattached). Branch on it, so the
    // reader is pointed at the right fix instead of guessing between them.
    const unattached =
      "⚠️ Chat is NOT attached to a project (chat.projectId is null). The learn gate keys on the CHAT's project, so this chat contributes NOTHING to any model — even though the panel shows the selected project as connected.";
    if (d.selectedProjectId == null) {
      out.push(
        `${unattached} No project is selected in the sidebar either, so there was nothing for the chat to adopt — SELECT a project, then re-open the chat. (Not an adopt bug.)`,
      );
    } else {
      out.push(
        `${unattached} A project IS selected (${fmtProject(d.selectedProjectId, d.selectedProjectName)}) and the chat still came up unattached, so the ADOPT path is the fault, not the selection — investigate the self-heal that binds an open chat to the active project.`,
      );
    }
  } else if (d.selectedProjectId != null && d.selectedProjectId !== d.projectId) {
    out.push(
      `⚠️ Chat's project (#${d.projectId}) differs from the panel's selected project (#${d.selectedProjectId}). The BuilderForce Models panel reflects the SELECTED project; this chat feeds project #${d.projectId}. They are different models — compare the versions below.`,
    );
  }

  if (ev && ev.version < 1) {
    out.push(
      `⚠️ The chat's project model is UNSEEDED (v0). Until a base model is seeded (version ≥ 1) the gate returns "not-seeded" and no turn contributes. This is why a learn step can report v0.`,
    );
  }
  if (ev && ev.version >= 1 && ev.mode !== 'connected') {
    out.push(`⚠️ The chat's project model is "${ev.mode}" (not connected) — read-only, so turns don't contribute.`);
  }
  // The gate reports the head it EVALUATED, and the contribution is queued behind it — so
  // once that learn lands the head is AHEAD of the reported version. That is the learn
  // arriving, not a fault (it fired on every healthy learning chat: "reported v22 · head
  // v23"). Only a head BEHIND the learn step is impossible for one head, since a queued
  // learn only ever moves it forward.
  if (d.lastLearn && d.lastLearn.learned && ev && ev.version >= 1 && ev.version < d.lastLearn.version) {
    out.push(
      `⚠️ Last turn's learn step evaluated v${d.lastLearn.version} but the chat's project head is v${ev.version} — BEHIND it. A queued learn only moves a head forward, so the learn step and the panel are resolving DIFFERENT projects/heads.`,
    );
  }
  // A pending question is the signal that the chat is blocked on a HUMAN, not finished.
  // The run has already ended (settled terminally on an ask_user), so every count below
  // reads as "done" — this is the one line that says it is not.
  const pending = d.pendingQuestions ?? [];
  if (pending.length > 0) {
    out.push(
      `⚠️ ${pending.length} question(s) are PENDING a human answer — the run ended on an ask_user and the chat is blocked until they are answered: ${pending.slice(0, 3).map((q) => `"${q.text.slice(0, 120)}"`).join('; ')}${pending.length > 3 ? `; …and ${pending.length - 3} more` : ''}`,
    );
  }

  const agentCount = d.agents?.length ?? 0;
  if (agentCount === 0) {
    out.push('ℹ️ No agents are invited into this chat (chats.list_agents is empty), so dispatched agents post nothing back here.');
  }

  // THE STAFFING GAP. Agents were invited, tickets were linked, and nothing ever ran —
  // which from inside the transcript is indistinguishable from a chat whose agents are
  // working on it. This is the signal that makes chat #103 legible on the first read:
  // three agents present, seven tickets linked, every code change made by the local
  // session, and no line anywhere saying so.
  const runs = d.runs;
  const selfServed = (d.sessionWork ?? 0) > 0;
  if (runs && agentCount > 0 && runs.linkedRunnableTickets > 0 && runs.runs.length === 0 && selfServed) {
    // The session changed and shipped the code itself — no dispatch was needed, so the
    // empty history is the editor path working, not a staffing gap (chat #275).
    out.push(
      `ℹ️ Self-served: the session recorded ${d.sessionWork} successful local work calls. The execution snapshot shows no dispatch for its ${runs.linkedRunnableTickets} runnable ticket(s).`,
    );
  } else if (runs && agentCount > 0 && runs.linkedRunnableTickets > 0 && runs.runs.length === 0) {
    const names = (d.agents ?? []).map((a) => a.name?.trim() || a.agentRef).join(', ');
    out.push(
      `⚠️ ${agentCount} agent(s) are in this chat (${names}) and ZERO runs have ever been started against its ${runs.linkedRunnableTickets} runnable ticket(s).`
        + ' The work was filed and staffed on paper; nobody was dispatched. Anything that got done was done by this session itself.'
        + ' Start one with the ▶ control on a linked ticket, or ask in-chat for the agent to be dispatched.',
    );
  }
  // Runs exist but none came from a person in this conversation — the work is moving,
  // just not because anyone asked here. Worth saying, because "it is running" and "it is
  // running for an unrelated reason" lead to different next actions.
  if (runs && runs.runs.length > 0 && !runs.dispatchers.some((dsp) => dsp.startsWith('user:'))) {
    out.push(
      `ℹ️ Every run on this chat's tickets was started by ${runs.dispatchers.join(', ')} — none by a person pressing Run. This conversation has not dispatched anything itself.`,
    );
  }
  // WHERE the runs could not build. A run with no sandbox has no shell at all, so it
  // edits over the git API and provably never compiled, type-checked or tested what it
  // wrote. From the transcript that is invisible: the run is green, the diff looks
  // plausible, and the first person to find out is whoever pulls the branch. Every plan
  // gets a sandbox, so the cause is on the run's own timeline (`runtime.sandbox`).
  const ran = runs?.runs ?? [];
  if (ran.length > 0) {
    const shellless = ran.filter((r) => runHasShell(r) === false);
    if (shellless.length === ran.length) {
      out.push(
        `⚠️ All ${ran.length} run(s) on this chat ran WITHOUT a sandbox shell: none of them could build, type-check or test the code they wrote. The run timeline's runtime.sandbox event says why (no container bound, the ticket's repository could not be cloned, or the sandbox failed to open).`,
      );
    } else if (shellless.length > 0) {
      out.push(
        `ℹ️ ${shellless.length} of ${ran.length} run(s) ran without a sandbox shell and could not build or test their own output (runs ${shellless.slice(0, 5).map((r) => `#${r.executionId}`).join(', ')}).`,
      );
    }
    const unknown = ran.filter((r) => r.executor == null && r.hostId == null);
    if (unknown.length === ran.length) {
      out.push(
        `ℹ️ No run on this chat recorded WHERE it executed. These predate the executor stamp, so "did it have a shell?" is unanswerable from here — read the runs' own tool audit.`,
      );
    }
  }
  // Completed runs that left nothing behind. The status says success; `produced` says
  // the branch, the PR and the lane are all untouched. Counting only FAILED runs is how
  // a board reached thousands of green executions against three finished tickets.
  const hollow = (runs?.runs ?? []).filter((r) => r.produced === false && r.status === 'completed');
  if (hollow.length > 0) {
    out.push(
      `⚠️ ${hollow.length} run(s) on this chat COMPLETED without producing anything — no commit, PR, merge or lane move (runs ${hollow.slice(0, 5).map((r) => `#${r.executionId}`).join(', ')}). A green run that shipped nothing is not progress; read those runs' output before dispatching the same work again.`,
    );
  }
  // The session percent is the weighted mean of EVERY linked ticket, not "did a
  // run finish". A reader who sees a green execution history and a 50% session
  // cannot tell which tickets are still open, or why nobody flipped them.
  const open = (d.tickets ?? []).filter(linkedTicketIsOpen);
  if (open.length > 0) {
    const shown = open.slice(0, 8);
    out.push(
      `⚠️ ${open.length} linked ticket(s) are still open. The session percent is the weighted mean of every linked ticket — a completed run does not close a spec, roadmap, epic or gap, and a ticket whose acceptance is unmet must not be flipped to done to make that percent read 100.`,
    );
    for (const tk of shown) {
      const title = tk.label ? ` "${tk.label}"` : '';
      out.push(`ℹ️ Still open: ${tk.kind} #${tk.ref}${title} (${tk.status}).`);
    }
    if (open.length > shown.length) {
      out.push(`ℹ️ …and ${open.length - shown.length} more open linked ticket(s).`);
    }
  }

  // Tool availability outranks most other causes: with no tools the model CANNOT
  // fetch anything, so every data question ends in "I don't have that" or an
  // announced-but-never-made call, with zero tool calls in the trace.
  const tools = d.tools;
  if (tools && !tools.loading) {
    if (tools.error) {
      out.push(
        `⚠️ The MCP tool catalog FAILED to load (${tools.error}), so the Brain has ${tools.count} tools and cannot fetch project data. Turns will say "I don't have that data" or announce a tool call and stop — with 0 tool calls in the trace. This is a wiring fault, not a model fault.`,
      );
    } else if (tools.count === 0) {
      out.push(
        '⚠️ The model has ZERO tools registered, so it cannot read tasks, projects, or any platform data — every data question can only be answered from the prompt. Expect "I don\'t have that data" and 0 tool calls. Check that McpExtensionsBridge is mounted and `/llm/v1/mcp/tools` returns a catalog.',
      );
    } else if (tools.advertisedMin === 0) {
      // A full registry and a turn that was handed NOTHING is the failure a ceiling
      // could never show: the catalog reads healthy, the model reads uncooperative,
      // and the relevance selection is the thing that actually broke.
      out.push(
        `⚠️ A turn in this run was advertised ZERO tools even though ${tools.count} are registered — the per-turn relevance selection, not the catalog, is what left the model empty-handed. Any "I don't have that data" answer on that turn is a selection fault, not a model fault.`,
      );
    }
  }

  // Account signals — the "it's not broken, you're on the free tier" class of cause.
  // A brand-new signup hits all of these at once, and every one of them presents as a
  // capability bug (weak model, refused request, turn that stops) unless it is named.
  const acct = d.account;
  const tokens = tokenMeter(acct);
  if (acct) {
    const free = acct.plan === 'free';
    const noCard = acct.billingStatus === 'none' || acct.billingStatus == null;
    // Each expectation is DERIVED from the data, never asserted from the plan name alone:
    // a free tenant can be premium-entitled and pay for its turns with its own key (chat
    // #275 ran Opus on the tenant's Anthropic key while this line said "no premium models,
    // funded by the shared free pool").
    const premium = acct.canUsePremiumModels === true;
    // `servedBy` is aggregated over every turn: `own` only when ALL were own-key, `mixed`
    // when some were and some were not — in which case neither funding claim is made.
    const mixed = acct.servedBy === 'mixed';
    const ownFunded = acct.servedBy === 'own' || (!mixed && (acct.modelFunding ?? '').startsWith('byo:'));
    const local = acct.modelFunding === 'local';
    if (!local && free && noCard) {
      const expect = ['the smaller monthly credit allowance'];
      if (!premium) expect.push('no premium/frontier models');
      if (!ownFunded && !mixed) expect.push('turns funded by the shared free pool');
      const facts = [
        ...(premium ? ['premium/frontier models ARE entitled on this tenant'] : []),
        ...(ownFunded ? ["this chat's turns were paid by your own connected provider account, not the shared pool"] : []),
        ...(mixed ? ["this chat's turns were served by more than one account (some by your own key, some by the shared pool)"] : []),
      ];
      out.push(
        `ℹ️ Free plan with NO payment method on file. Expect ${expect.length > 1 ? `${expect.slice(0, -1).join(', ')}, and ${expect[expect.length - 1]}` : expect[0]} — none of this is a fault.`
          + (facts.length ? ` (${facts.join('; ')}.)` : '')
          + ` Adding a card (or connecting your own provider account) lifts ${expect.length === 3 ? 'all three' : 'these limits'}.`,
      );
    } else if (!local && free) {
      out.push(`ℹ️ Free plan — ${premium ? 'premium/frontier models ARE entitled on this tenant' : 'premium/frontier models are not entitled'} and the monthly credit allowance is the free tier's.`);
    }
    if (acct.billingStatus === 'past_due') {
      out.push('⚠️ Billing status is past_due — plan entitlements may be suspended until payment succeeds, which reads as sudden model/quota downgrade.');
    }
    const tokenState = allowanceState(tokens);
    if (tokens && tokenState === 'exhausted') {
      out.push(
        `⚠️ AI credit allowance is EXHAUSTED (${tokens.used.toLocaleString('en-US')} / ${tokens.limit.toLocaleString('en-US')} this period). The gateway returns 402 \`ai_credits_exhausted\` for paid models (Auto keeps working), so those turns fail or stop mid-answer until ${acct.resetsAt ?? 'the period resets'}.`,
      );
    } else if (tokens && tokenState === 'warn') {
      out.push(
        `⚠️ AI credit allowance is ${tokens.percentUsed}% used (${tokens.remaining.toLocaleString('en-US')} left, resets ${acct.resetsAt ?? 'at period end'}). Long turns may be cut off by the cap before the model finishes.`,
      );
    }
    if (acct.modelFunding === 'premium' && acct.canUsePremiumModels === false && !ownFunded) {
      out.push(
        `ℹ️ The shared plan does not cover the configured premium model "${acct.model}". See the run trace for the model served and any provider failure or fallback.`,
      );
    }
    if ((acct.byoProviders?.length ?? 0) === 0 && free && !local && !ownFunded) {
      out.push('ℹ️ No bring-your-own provider accounts connected, so every turn spends the plan allowance above. Connecting your own Claude/OpenAI account makes turns $0 against the plan.');
    }
  }
  return out;
}
