import { describe, it, expect } from 'vitest';
import {
  buildBrainTriageReport,
  computeBrainDiagnostics,
  detectAnnouncedButUnmadeToolCall,
  detectUnbackedTicketClaim,
  detectUnbackedWriteClaim,
  formatBrainDiagnostics,
  isFailedToolResult,
  type BrainTraceEvent,
} from './brainTriage';
import type { BrainMessage } from './types';
import { providerFailureVerdict } from './providerFailureCause';

it('records a stopped question and all 13 gateway failovers in its diagnostic verdict', () => {
  const messages = [{ role: 'user', content: 'What should we do about this recommendation?', createdAt: '2026-11-21T00:00:00Z' }] as BrainMessage[];
  const turns: BrainTraceEvent[] = Array.from({ length: 13 }, (_, i) => ({
    ts: `2026-11-21T00:00:${String(i + 1).padStart(2, '0')}Z`,
    category: 'llm', label: 'llm.complete', args: { step: i, failovers: 'direct/moonshot/kimi-k3:429 rate_limit' },
  }));
  expect(computeBrainDiagnostics(turns, undefined, messages).likelyCause).toBe('unanswered-question');
  const result = computeBrainDiagnostics([...turns, { ts: '2026-11-21T00:00:14Z', category: 'message', label: 'agent.stopped' }], undefined, messages);
  expect(result).toMatchObject({ outcome: 'stopped', likelyCause: 'stopped', modelFailovers: 13 });
});

describe('isFailedToolResult', () => {
  it('flags { ok: false } and error fields', () => {
    expect(isFailedToolResult({ ok: false, error: 'no repo bound' })).toBe(true);
    expect(isFailedToolResult({ error: 'boom' })).toBe(true);
    expect(isFailedToolResult('{"ok":false,"error":"x"}')).toBe(true);
  });
  it('does not flag successful results', () => {
    expect(isFailedToolResult({ ok: true, paths: [] })).toBe(false);
    expect(isFailedToolResult(null)).toBe(false);
    expect(isFailedToolResult('done')).toBe(false);
  });
  it('does not flag legit data that merely contains the word "error"', () => {
    // A task whose title/description mentions "error" is a success, not a failure.
    expect(isFailedToolResult({ ok: true, tasks: [{ id: 1, title: 'Fix login error' }] })).toBe(false);
    expect(isFailedToolResult([{ title: 'Investigate failed deploy' }])).toBe(false);
    expect(isFailedToolResult('No errors found')).toBe(false);
    // An object with a non-string `error` field (e.g. a count) is not a failure.
    expect(isFailedToolResult({ ok: true, errorCount: 0 })).toBe(false);
  });
  it('still flags a stringified error envelope', () => {
    expect(isFailedToolResult('{"ok":false,"reason":"x"}')).toBe(true);
    expect(isFailedToolResult('{"error":"boom"}')).toBe(true);
  });
});

/**
 * The "VSIX doesn't execute, it just dies" failure: the model writes its tool calls as
 * PROSE, the agent loop only runs structured `tool_calls`, so nothing ever executes —
 * while every other signal (no errors, no truncation, low tokens) reads perfectly
 * clean and the run used to be scored "healthy".
 */
describe('detectAnnouncedButUnmadeToolCall', () => {
  const msg = (role: string, content: string): BrainMessage => ({ role, content } as BrainMessage);
  const llm: BrainTraceEvent = { ts: '', category: 'llm', label: 'llm.complete', usage: { prompt: 3454, completion: 663 } };
  const toolEv: BrainTraceEvent = { ts: '', category: 'tool', label: 'builtin_chats_list_tickets', result: { ok: true } };

  it('flags a bare advertised tool id typed into prose', () => {
    const messages = [msg('assistant', 'run tool builtin_chats_list_tickets with chatId is 85')];
    expect(detectAnnouncedButUnmadeToolCall([llm], messages)).toBe(true);
  });

  it('flags a first-person announcement that never became a call', () => {
    const messages = [msg('assistant', "I'll start by listing the tickets. Calling the required function now.")];
    expect(detectAnnouncedButUnmadeToolCall([llm], messages)).toBe(true);
    expect(detectAnnouncedButUnmadeToolCall([llm], [msg('assistant', 'I will now call the tool to list them.')])).toBe(true);
  });

  it('stays silent once the run actually made a tool call', () => {
    const messages = [msg('assistant', 'run tool builtin_chats_list_tickets with chatId is 85')];
    expect(detectAnnouncedButUnmadeToolCall([llm, toolEv], messages)).toBe(false);
  });

  it('does not fire on ordinary talk about tooling, or on the user\'s own words', () => {
    expect(detectAnnouncedButUnmadeToolCall([llm], [msg('assistant', 'You can use the export tool in Settings.')])).toBe(false);
    expect(detectAnnouncedButUnmadeToolCall([llm], [msg('assistant', 'Visit builderforce.ai for the docs.')])).toBe(false);
    expect(detectAnnouncedButUnmadeToolCall([llm], [msg('user', 'run tool builtin_chats_list_tickets')])).toBe(false);
  });

  it('makes the verdict the cause instead of scoring the run healthy', () => {
    const messages = [msg('assistant', 'run tool builtin_chats_list_tickets with chatId is 85')];
    expect(computeBrainDiagnostics([llm], undefined, messages).likelyCause).toBe('tool-calls-not-emitted');
    // Same trace, no narrated call ⇒ the old healthy verdict still stands.
    expect(computeBrainDiagnostics([llm], undefined, [msg('assistant', 'Here is the summary.')]).likelyCause).toBe('healthy');
  });

  it('surfaces the verdict in the report a user pastes', () => {
    const report = buildBrainTriageReport({
      capturedAt: '2026-07-25T00:00:00.000Z',
      events: [llm],
      messages: [msg('assistant', "I'll call the tool to list the tickets for chat #85 now.")],
    });
    expect(report).toContain('TOOL CALLS NOT EMITTED');
  });
});

describe('detectUnbackedWriteClaim', () => {
  const msg = (role: string, content: string): BrainMessage => ({ role, content } as BrainMessage);
  const toolEv = (label: string, result: unknown, isError = false): BrainTraceEvent =>
    ({ ts: '', category: 'tool', label, result, isError });

  it('flags a "I updated the roadmap" claim with no successful write tool call', () => {
    const events = [toolEv('attachments.read', { content: '…' })];
    const messages = [msg('assistant', "I've updated the roadmap file with the new IDs.")];
    expect(detectUnbackedWriteClaim(events, messages)).toBe(true);
  });

  it('does NOT flag when a write tool actually succeeded this run', () => {
    const events = [toolEv('attachments.write', { key: '1/u/rm.md', updated: true })];
    const messages = [msg('assistant', 'Saved the updated ROADMAP.md.')];
    expect(detectUnbackedWriteClaim(events, messages)).toBe(false);
  });

  it('does NOT count a FAILED write as backing the claim', () => {
    const events = [toolEv('builtin_attachments_write', { ok: false, error: 'attachment not found' }, false)];
    const messages = [msg('assistant', 'Done — I wrote the changes back to the file.')];
    expect(detectUnbackedWriteClaim(events, messages)).toBe(true);
  });

  it('counts the IDE workspace writers (write_file / edit_file) as backing the claim', () => {
    // The VS Code run edits files with its own tools; the gateway-only list flagged
    // every such run "UNBACKED" — observed on a chat whose edit had opened a ticket.
    const messages = [msg('assistant', 'Updated ROADMAP.md with the new section.')];
    expect(detectUnbackedWriteClaim([toolEv('edit_file', { ok: true })], messages)).toBe(false);
    expect(detectUnbackedWriteClaim([toolEv('write_file', { ok: true, change: 'created' })], messages)).toBe(false);
    expect(detectUnbackedWriteClaim([toolEv('edit_file', { ok: false, error: 'old_string not found' })], messages)).toBe(true);
  });

  it('ignores assistant prose that is not a file-save claim', () => {
    const events: BrainTraceEvent[] = [];
    const messages = [msg('assistant', 'I created 3 tasks and 2 objectives on the board.')];
    expect(detectUnbackedWriteClaim(events, messages)).toBe(false);
  });
});

describe('context verdict — paged reads are not lost context', () => {
  const msg = (role: string, content: string): BrainMessage => ({ role, content } as BrainMessage);
  const llmTurn = (prompt: number): BrainTraceEvent => ({ ts: '', category: 'llm', label: 'llm.complete', usage: { prompt, completion: 40 } });
  /** A turn the output ceiling CUT SHORT — the consequence that turns pressure into exhaustion. */
  const truncatedTurn = (prompt: number): BrainTraceEvent =>
    ({ ts: '', category: 'llm', label: 'llm.complete', usage: { prompt, completion: 4_096 }, finishReason: 'length' });
  const cut = (label: string, resultBytes: number): BrainTraceEvent =>
    ({ ts: '', category: 'tool', label, result: { ok: true }, truncated: true, resultBytes });

  it('counts a read_file window as PAGED, and does not call it context exhaustion', () => {
    // A 182 KB ROADMAP read arrives as several 16k windows, each naming its next offset.
    const d = computeBrainDiagnostics(
      [llmTurn(3_000), cut('read_file', 182_000)],
      undefined,
      [msg('user', 'What does the roadmap say?'), msg('assistant', 'It lists three open items.')],
    );
    expect(d.truncatedToolResults).toBe(0);
    expect(d.pagedReadWindows).toBe(1);
    expect(d.likelyCause).not.toBe('context-exhaustion');
    expect(formatBrainDiagnostics(d).join('\n')).toContain('1 read_file window(s) paged');
  });

  it('names the evidence behind a context verdict instead of asserting the window was outgrown', () => {
    const d = computeBrainDiagnostics(
      [truncatedTurn(146_228), cut('builtin_manager_stalled_tickets', 9_000)],
      undefined,
      [msg('user', 'Which tickets are stuck?'), msg('assistant', 'Several.')],
    );
    expect(d.likelyCause).toBe('context-exhaustion');
    const report = formatBrainDiagnostics(d).join('\n');
    expect(report).toContain('the prompt peaked at 146,228 tokens');
    // A trim to the per-result budget is the budget WORKING — never "cut before the
    // model saw them", which is what made a routine line read as the headline failure.
    expect(report).toContain('1 tool result(s) were trimmed to the 6 KB tool-result budget (by design)');
    expect(report).not.toContain('cut before the model saw them');
    expect(report).not.toContain('outgrew the model window');
  });

  it('is PRESSURE, not exhaustion, when nothing was cut short by it (chat #113)', () => {
    // A 90k prompt against a 64k-token history budget is the design working: system
    // prompt + tool catalog + transcript. Fourteen trims are the 6 KB per-result
    // budget doing its job. Nothing failed, so nothing may be diagnosed.
    const d = computeBrainDiagnostics(
      // Fourteen DIFFERENT listings, so the only signal in play is the trimming.
      [llmTurn(90_129), ...Array.from({ length: 14 }, (_, i) => cut(`builtin_list_${i}`, 9_000))],
      undefined,
      [msg('user', 'Which advisors are on the platform?'), msg('assistant', 'Fourteen, across three regions.')],
    );
    expect(d.contextPressureOnly).toBe(true);
    expect(d.likelyCause).not.toBe('context-exhaustion');
    expect(d.likelyCause).toBe('healthy');
    const report = formatBrainDiagnostics(d).join('\n');
    expect(report).not.toContain('CONTEXT EXHAUSTION');
    expect(report).toContain('Context: pressure noted');
    expect(report).toContain('prompt peaked at 90,129 tokens');
    expect(report).toContain('14 tool result(s) trimmed to the 6 KB budget by design');
    expect(report).toContain('no turn was cut short by it');
    expect(report).toContain('64,000-token budget');
  });

  it('does not call a prompt within the transcript budget context pressure at all', () => {
    // The old threshold was a hardcoded 24k, left behind when the history budget
    // became 64k — so every healthy coding turn tripped it.
    const d = computeBrainDiagnostics(
      [llmTurn(46_228)],
      undefined,
      [msg('user', 'Which tickets are stuck?'), msg('assistant', 'Several.')],
    );
    expect(d.contextPressureOnly).toBe(false);
    expect(d.likelyCause).toBe('healthy');
  });

  it('names the model a failed turn broke on, and omits the auto-routing placeholder', () => {
    const failed = (model: string): BrainTraceEvent => ({
      ts: '', category: 'error', label: 'llm.complete', isError: true,
      args: { model, step: 3 }, result: 'RepetitionLoopError: the model got stuck repeating itself',
    });
    const report = formatBrainDiagnostics(computeBrainDiagnostics(
      [llmTurn(3_000), failed('direct/qwen/qwen3.8-max'), failed('default')],
      undefined,
      [msg('user', 'fix this')],
    )).join('\n');
    expect(report).toContain('Failed step: llm.complete on direct/qwen/qwen3.8-max — RepetitionLoopError');
    expect(report).toContain('Failed step: llm.complete — RepetitionLoopError');
  });

  it('appends the failed request detail under a failed step that carries one', () => {
    const failed: BrainTraceEvent = {
      ts: '', category: 'error', label: 'llm.complete', isError: true,
      args: {
        model: 'local/kimi-code/k3',
        step: 2,
        failure: {
          phase: 'headers',
          destination: { kind: 'provider', label: 'Kimi Code', host: 'api.kimi.ai' },
          elapsedMs: 240_000, idleMs: 240_000, requestBytes: 20_480, messageCount: 12, toolCount: 5, credential: 'resolved',
        },
      },
      result: 'StreamInterruptedError: Kimi Code (api.kimi.ai) sent no response for 240s',
    };
    const report = formatBrainDiagnostics(computeBrainDiagnostics([llmTurn(3_000), failed], undefined, [msg('user', 'go')])).join('\n');
    expect(report).toContain('Failed step: llm.complete on local/kimi-code/k3');
    expect(report).toContain('  destination Kimi Code (api.kimi.ai) · no response headers · after 240s · request 20.0 KB · 12 messages · 5 tools · credential resolved');
  });

  it('structures a role-gate refusal — required role, caller role and the remedy on the failed step', () => {
    // The BuiltinToolForbiddenError message carries both roles as TEXT; a run that died
    // on the gate used to read as an unexplained refusal. Now the gate is parsed out.
    const gated: BrainTraceEvent = {
      ts: '', category: 'error', label: 'builtin_tasks_create', isError: true,
      result: "HTTP 403 — 'tasks.create' changes workspace data and requires at least the 'developer' role (caller has 'contributor')",
    };
    const d = computeBrainDiagnostics([llmTurn(3_000), gated], undefined, [msg('user', 'file a ticket')]);
    expect(d.errorSteps[0]).toMatchObject({
      label: 'builtin_tasks_create',
      requiredRole: 'developer',
      callerRole: 'contributor',
      remediation: 'Re-select the workspace or ask a manager to raise your role.',
    });
    const report = formatBrainDiagnostics(d).join('\n');
    expect(report).toContain(
      "Failed step: builtin_tasks_create — HTTP 403 — 'tasks.create' changes workspace data and requires at least the 'developer' role (caller has 'contributor')" +
      ' — requires developer, caller is contributor; Re-select the workspace or ask a manager to raise your role.',
    );
  });

  it('leaves a failed step with no role gate exactly as it rendered before', () => {
    const plain: BrainTraceEvent = {
      ts: '', category: 'error', label: 'builtin_attachments_read', isError: true,
      result: 'attachment not found',
    };
    const d = computeBrainDiagnostics([llmTurn(3_000), plain], undefined, [msg('user', 'read it')]);
    expect(d.errorSteps[0]).toEqual({ label: 'builtin_attachments_read', message: 'attachment not found' });
    const report = formatBrainDiagnostics(d).join('\n');
    expect(report).toContain('Failed step: builtin_attachments_read — attachment not found');
    expect(report).not.toMatch(/— requires /);
  });

  it('reports which model broke mid-turn and was retried, so a retry that also failed is visible', () => {
    const interrupted: BrainTraceEvent = {
      ts: '', category: 'message', label: 'llm.stream_interrupted',
      args: { model: 'direct/qwen/qwen3.8-max', step: 4 }, result: 'RepetitionLoopError — retrying this turn on another connected model.',
    };
    const d = computeBrainDiagnostics([llmTurn(3_000), interrupted], undefined, [msg('user', 'fix this')]);
    expect(d.streamRetries).toEqual(['direct/qwen/qwen3.8-max']);
    expect(formatBrainDiagnostics(d).join('\n')).toContain('Stream retries: 1 — direct/qwen/qwen3.8-max broke mid-turn');
  });
});

describe('detectUnbackedTicketClaim', () => {
  const msg = (role: string, content: string): BrainMessage => ({ role, content } as BrainMessage);
  const toolEv = (label: string, result: unknown, isError = false): BrainTraceEvent =>
    ({ ts: '', category: 'tool', label, result, isError });

  it('flags "I filed it as a bug ticket" when no create/link tool succeeded', () => {
    const events = [toolEv('builtin_search_code', { matches: [] })];
    const messages = [msg('assistant', "I've filed it as a bug ticket, tracked on the board (project 11).")];
    expect(detectUnbackedTicketClaim(events, messages)).toBe(true);
  });

  it('does NOT flag when tasks.create actually succeeded', () => {
    const events = [toolEv('builtin_tasks_create', { id: 343, taskType: 'gap' })];
    const messages = [msg('assistant', 'Created the gap and linked it to this chat.')];
    expect(detectUnbackedTicketClaim(events, messages)).toBe(false);
  });

  it('does NOT flag when the chat-link tool succeeded', () => {
    const events = [toolEv('builtin_chats_link_ticket', { ok: true })];
    const messages = [msg('assistant', 'Linked the gap to the chat.')];
    expect(detectUnbackedTicketClaim(events, messages)).toBe(false);
  });

  it('counts a FAILED create as NOT backing the claim', () => {
    const events = [toolEv('builtin_tasks_create', { ok: false, error: 'nope' }, false)];
    const messages = [msg('assistant', 'Opened a gap ticket for the observability fix.')];
    expect(detectUnbackedTicketClaim(events, messages)).toBe(true);
  });
});

describe('buildBrainTriageReport', () => {
  const events: BrainTraceEvent[] = [
    { ts: '2026-06-13T00:00:00.000Z', category: 'llm', label: 'llm.complete', durationMs: 1200, args: { model: 'x', step: 0, toolCalls: 1 }, result: '1 tool call(s)' },
    { ts: '2026-06-13T00:00:01.000Z', category: 'tool', label: 'write_file', durationMs: 5, args: { path: 'a.md' }, result: { ok: false, error: 'no repo bound' }, isError: true },
    { ts: '2026-06-13T00:00:02.000Z', category: 'tool', label: 'finish', durationMs: 1, args: {}, result: { ok: true } },
  ];

  it('captures the full tool chain, errors-first, with derived logs', () => {
    const report = buildBrainTriageReport({
      capturedAt: '2026-06-13T00:00:03.000Z',
      events,
      messages: [{ id: 1, role: 'user', content: 'hi', metadata: null, seq: 1, createdAt: '2026-06-13T00:00:00.000Z' }],
      chatId: 42,
      agentLabel: 'Brain (default)',
    });
    expect(report).toContain('=== BuilderForce Brain Triage ===');
    expect(report).toContain('Chat:      #42');
    // The failed write_file is counted and surfaced in the Errors section.
    expect(report).toContain('Steps: 3 · Errors: 1 · Messages: 1');
    expect(report).toContain('--- Errors (1) ---');
    expect(report).toContain('no repo bound');
    // Full trace + derived logs + transcript are all present.
    expect(report).toContain('--- Execution trace (3) ---');
    expect(report).toContain('write_file (tool) · 5ms · ERROR');
    expect(report).toContain('--- Logs (3) ---');
    expect(report).toContain('--- Conversation (1) ---');
    expect(report).toContain('USER: hi');
  });

  it('reports an empty run without throwing', () => {
    const report = buildBrainTriageReport({ capturedAt: '2026-06-13T00:00:03.000Z', events: [] });
    expect(report).toContain('Steps: 0 · Errors: 0 · Messages: 0');
  });

  it('surfaces the account + a connected-but-unresolved BYO provider WITH its reason', () => {
    const report = buildBrainTriageReport({
      capturedAt: '2026-06-13T00:00:03.000Z',
      surface: 'VS Code (VSIX)',
      events: [
        {
          ts: '2026-06-13T00:00:00.000Z', category: 'llm', label: 'llm.complete',
          args: { model: 'deepseek/deepseek-v4-flash', step: 0, toolCalls: 1, account: 'shared', byoUnresolved: 'anthropic:revoked' },
          result: '1 tool call(s)',
        },
      ],
    });
    expect(report).toContain('Surface: VS Code (VSIX)');
    expect(report).toContain('Account: the shared model pool');
    // The connected-but-unresolved Anthropic account is flagged WITH the precise reason + fix.
    expect(report).toContain('⚠ CONNECTED ACCOUNT NOT USED');
    expect(report).toContain('anthropic (revoked)');
    expect(report).toContain('reconnect it in the web app under Settings ▸ API Keys');
  });

  it('renders the tenant-mismatch reason (connected in another workspace) distinctly', () => {
    const report = buildBrainTriageReport({
      capturedAt: '2026-06-13T00:00:03.000Z',
      events: [
        {
          ts: '2026-06-13T00:00:00.000Z', category: 'llm', label: 'llm.complete',
          args: { model: 'x', step: 0, toolCalls: 0, account: 'shared', byoUnresolved: 'anthropic:other-workspace' },
          result: 'ok',
        },
      ],
    });
    expect(report).toContain('anthropic (other-workspace)');
    expect(report).toContain('connected this account in a DIFFERENT workspace');
  });
});

describe('tool exposure + stall handling signals', () => {
  /** One `llm` turn as the run loop records it. */
  const turn = (step: number, args: Record<string, unknown>): BrainTraceEvent => ({
    ts: `2026-06-13T00:00:0${step}.000Z`,
    category: 'llm',
    label: 'llm.complete',
    args: { model: 'x', requestedModel: 'x', step, toolCalls: 0, ...args },
    result: 'ok',
  });

  it('reports how many tools each turn was actually offered, not the catalog total', () => {
    const d = computeBrainDiagnostics([
      turn(0, { advertisedTools: 40, catalogTools: 317 }),
      turn(1, { advertisedTools: 64, catalogTools: 317 }),
    ]);
    expect(d.advertisedToolsLastTurn).toBe(64);
    expect(d.advertisedToolsMin).toBe(40);
    expect(d.catalogTools).toBe(317);
    expect(formatBrainDiagnostics(d).join('\n')).toContain('Tools advertised per turn: 40–64 (of 317 in the catalog)');
  });

  it('blames the catalog, not the model, when a turn was handed zero tools', () => {
    const d = computeBrainDiagnostics(
      [turn(0, { advertisedTools: 0, catalogTools: 0 })],
      undefined,
      [{ id: 1, role: 'assistant', content: "I'll call the tool now.", metadata: null, seq: 1, createdAt: '' }],
    );
    expect(d.likelyCause).toBe('no-tools-advertised');
    expect(formatBrainDiagnostics(d).join('\n')).toContain('Switching models will not help.');
  });

  it('names a tool the selection dropped instead of blaming the model for not calling it', () => {
    const d = computeBrainDiagnostics(
      [turn(0, { advertisedTools: 12, catalogTools: 317, narratedUnadvertised: ['builtin_chats_list_tickets'] })],
      undefined,
      [{ id: 1, role: 'assistant', content: 'I will call builtin_chats_list_tickets now.', metadata: null, seq: 1, createdAt: '' }],
    );
    expect(d.narratedUnadvertisedTools).toEqual(['builtin_chats_list_tickets']);
    expect(d.likelyCause).toBe('tool-not-advertised');
    const text = formatBrainDiagnostics(d).join('\n');
    expect(text).toContain('TOOL NOT ADVERTISED');
    expect(text).toContain('Narrated but never advertised: builtin_chats_list_tickets');
  });

  it('regression: chat #128305 — a run that ENDED on a provider failure after a gate re-prompt ranks provider-failure above tool-not-advertised', () => {
    const failed: BrainTraceEvent = {
      ts: '2026-06-13T00:00:05.000Z',
      category: 'error',
      label: 'llm.complete',
      args: { model: 'xai-oauth/grok-4.7', step: 2, failure: { phase: 'body', destination: { kind: 'gateway', label: 'gw', host: 'gw' }, elapsedMs: 1, idleMs: 1, requestBytes: 384_000, messageCount: 88, toolCount: 0 } },
      result: 'StreamInterruptedError: stream ended (xAI doom-loop check: tail_repetition:64@response)',
      isError: true,
    };
    const d = computeBrainDiagnostics(
      [
        turn(0, { advertisedTools: 12, catalogTools: 317 }),
        turn(1, { advertisedTools: 0, catalogTools: 317, narratedUnadvertised: ['git_commit'] }),
        { ts: '2026-06-13T00:00:04.000Z', category: 'message', label: 'loop.recover_unshipped_change', args: { step: 1 }, result: 're-prompted' },
        failed,
      ],
      undefined,
      [{ id: 1, role: 'assistant', content: 'Final report. I will call git_commit next.', metadata: null, seq: 1, createdAt: '' }],
    );
    expect(d.narratedUnadvertisedTools).toEqual(['git_commit']);
    expect(d.likelyCause).toBe('provider-failure');
    expect(d.providerFailure).toMatchObject({ model: 'xai-oauth/grok-4.7', failoverTried: false, gateRepromptedNoTools: true });
    const text = formatBrainDiagnostics(d).join('\n');
    expect(text).toContain('PROVIDER FAILURE');
    expect(text).toContain('xai-oauth/grok-4.7');
    expect(text).toContain('No failover to another model was tried.');
    expect(text).toContain('a delivery gate re-prompted a turn that offered no tools (the model was asked to act with nothing to act with)');
    expect(text).not.toContain('TOOL NOT ADVERTISED');
    // The run kept its answer: the headline says so, and never that the run ended on the error.
    const kept = providerFailureVerdict({ ...d.providerFailure!, answerKept: true });
    expect(kept.startsWith('PROVIDER FAILURE on the re-prompt — the run kept the answer it had already given')).toBe(true);
    expect(kept).not.toContain('ended on the error');
  });

  it('flags a turn handed tools that answered in prose instead of calling them', () => {
    const d = computeBrainDiagnostics(
      [turn(0, { advertisedTools: 12, catalogTools: 317, answeredInProse: true })],
      undefined,
      [{ id: 1, role: 'assistant', content: 'Here is how I would approach that task, step by step…', metadata: null, seq: 1, createdAt: '' }],
    );
    expect(d.answeredInProse).toBe(true);
    expect(d.likelyCause).toBe('answered-in-prose');
    const text = formatBrainDiagnostics(d).join('\n');
    expect(text).toContain('ANSWERED IN PROSE');
    expect(text).toContain('described the work instead of doing it');
  });

  it('counts the loop re-prompts and model swaps, so a stalled run shows what was tried', () => {
    const d = computeBrainDiagnostics([
      turn(0, { advertisedTools: 20 }),
      { ts: '2026-06-13T00:00:01.000Z', category: 'message', label: 'loop.recover_announced_tool_call', result: 'x' },
      { ts: '2026-06-13T00:00:02.000Z', category: 'message', label: 'loop.recover_announced_tool_call', result: 'x' },
      { ts: '2026-06-13T00:00:03.000Z', category: 'message', label: 'loop.model_failover', result: 'x' },
      { ts: '2026-06-13T00:00:04.000Z', category: 'error', label: 'loop.stall_unrecovered', result: 'x', isError: true },
    ]);
    expect(d.stallRecoveries).toBe(2);
    expect(d.modelFailovers).toBe(1);
    expect(d.stallUnrecovered).toBe(true);
    expect(formatBrainDiagnostics(d).join('\n')).toContain('Stall handling: 2 re-prompt(s) · 1 model failover(s) · GAVE UP');
  });

  /**
   * Regression, chat #105: two re-prompts, zero tool calls, and the run ended on a
   * narration the stall detector missed. No `stall_unrecovered` step was written, so
   * the report used to say "recovered" about a run that never ran a tool.
   */
  it('says NOT recovered when no tool ran after the last re-prompt', () => {
    const recovery = (s: number): BrainTraceEvent => ({ ts: `2026-09-13T00:00:0${s}.000Z`, category: 'message', label: 'loop.recover_announced_tool_call', result: 'x' });
    const stalled = computeBrainDiagnostics([turn(0, { advertisedTools: 67 }), recovery(1), turn(1, { advertisedTools: 67 }), recovery(2), turn(2, { advertisedTools: 67 })]);
    expect(stalled.stallRecovered).toBe(false);
    expect(formatBrainDiagnostics(stalled).join('\n')).toContain('Stall handling: 2 re-prompt(s) · 0 model failover(s) · NOT recovered');

    const tool: BrainTraceEvent = { ts: '2026-09-13T00:00:03.000Z', category: 'tool', label: 'builtin_chats_list_tickets', result: { ok: true } };
    const recovered = computeBrainDiagnostics([turn(0, { advertisedTools: 67 }), recovery(1), tool]);
    expect(recovered.stallRecovered).toBe(true);
    expect(formatBrainDiagnostics(recovered).join('\n')).toContain('Stall handling: 1 re-prompt(s) · 0 model failover(s) · recovered');
  });

  it('does not count the loop\u2019s OWN deliberate model failover as a gateway downgrade', () => {
    // After a failover every turn differs from the run's original ask. Comparing against
    // that ask made a run the loop successfully RESCUED report "context exhaustion".
    const d = computeBrainDiagnostics(
      [
        turn(0, { model: 'grok', requestedModel: 'grok', advertisedTools: 20 }),
        turn(1, { model: 'sonnet', requestedModel: 'sonnet', advertisedTools: 20, toolCalls: 1 }),
      ],
      'grok',
    );
    expect(d.downgradeEvents).toBe(0);
  });

  it('still flags a real gateway downgrade — resolved differs from what THAT turn asked for', () => {
    const d = computeBrainDiagnostics(
      [turn(0, { model: 'gpt-4o-mini', requestedModel: 'sonnet', advertisedTools: 20 })],
      'sonnet',
    );
    expect(d.downgradeEvents).toBe(1);
  });
});

/**
 * The memory-first short-circuit answers WITHOUT calling a model, so its turn has no
 * `llm` event, no tokens and no tool steps — indistinguishable from "the model refused
 * to emit tool calls" unless the report names it. It matters most when the answering
 * head is the project Evermind SSM: it cannot call tools at all, so a garbled or stale
 * reply is explained by WHO answered, not by which model was picked.
 */
describe('memory-first answers in the diagnostics', () => {
  const memStep = (over: Record<string, unknown> = {}): BrainTraceEvent => ({
    ts: '',
    category: 'recall',
    label: 'evermind.answer',
    args: { query: 'what project is this chat associated with ?' },
    result: { source: 'evermind', skippedLlm: true, version: 768, evermindProjectId: 42, ...over },
  });

  it('names ANSWERED FROM MEMORY when no model ran, instead of blaming the model', () => {
    const d = computeBrainDiagnostics([memStep()], undefined, []);
    expect(d.likelyCause).toBe('memory-answered');
    expect(d.memoryAnswers).toEqual([{ source: 'evermind', version: 768, projectId: 42 }]);
    const report = formatBrainDiagnostics(d).join('\n');
    expect(report).toContain('ANSWERED FROM MEMORY');
    expect(report).toContain('project #42');
    expect(report).toContain('cannot call tools');
    // The remedy the model-fault verdicts prescribe is actively wrong here.
    expect(report).toContain('Switching models changes nothing');
  });

  it('distinguishes a Q&A cache replay from an SSM generation', () => {
    const d = computeBrainDiagnostics([memStep({ source: 'qa-cache', version: undefined, evermindProjectId: undefined })], undefined, []);
    expect(d.memoryAnswers).toEqual([{ source: 'qa-cache' }]);
    expect(formatBrainDiagnostics(d).join('\n')).toContain('replay of an earlier answer');
  });

  it('does NOT hijack the verdict on a mixed run, but still reports the memory turn', () => {
    // A run where the model narrated its calls AND an earlier turn came from memory:
    // the model fault is still the thing to fix, and the memory turn is still stated.
    const llm: BrainTraceEvent = { ts: '', category: 'llm', label: 'llm.complete', args: { advertisedTools: 20 }, usage: { prompt: 3454, completion: 663 } };
    const messages = [{ role: 'assistant', content: 'run tool builtin_chats_list_tickets with chatId is 85' } as BrainMessage];
    const d = computeBrainDiagnostics([memStep(), llm], undefined, messages);
    expect(d.likelyCause).toBe('tool-calls-not-emitted');
    expect(formatBrainDiagnostics(d).join('\n')).toContain('Answered from memory (LLM skipped): 1 turn(s)');
  });

  it('ignores a recall step that did NOT skip the model', () => {
    const d = computeBrainDiagnostics([memStep({ skippedLlm: false })], undefined, []);
    expect(d.memoryAnswers).toEqual([]);
    expect(d.likelyCause).not.toBe('memory-answered');
  });
});

describe('formatBrainDiagnostics turn log', () => {
  it('includes an ordered Turn log so each output is attributable', () => {
    const events: BrainTraceEvent[] = [
      {
        ts: '', category: 'llm', label: 'llm.complete',
        args: { model: 'xai-oauth/grok-4.6', toolCalls: 0, upstreamFunctionCalls: 0 },
        textChars: 80, durationMs: 500,
      },
      {
        ts: '', category: 'llm', label: 'llm.complete',
        args: { model: 'direct/qwen/qwen3.8-max', toolCalls: 2 },
        textChars: 0, durationMs: 400,
      },
    ];
    const report = formatBrainDiagnostics(computeBrainDiagnostics(events)).join('\n');
    expect(report).toContain('Turn log:');
    expect(report).toContain('1. xai-oauth/grok-4.6 · 0 tool call(s) · text-only · raw response: 0 structured call(s) · 500ms');
    expect(report).toContain('2. direct/qwen/qwen3.8-max · 2 tool call(s) · 400ms');
    expect(report).toContain('Per model:');
  });
});

/**
 * Chat #113: a work-mode run that filed twelve tickets, made 141 tool calls and staffed
 * nobody — every coordination call refused `403 manager role required`. Every other
 * signal in the report read clean, so the verdict was "healthy" over a run whose whole
 * output was unstarted work. The verdict now names it.
 */
describe('work filed but not staffed', () => {
  const create = (i: number): BrainTraceEvent => ({
    ts: `2026-09-15T10:0${i % 10}:00.000Z`,
    category: 'tool',
    label: 'builtin_tasks_create',
    // Distinct args on purpose: identical back-to-back calls are a REPETITION signal,
    // and twelve genuinely different creates must not read as a loop.
    args: { title: `Ticket ${i}` },
    result: { ok: true, id: i },
  });
  const refused = (label: string, taskId: number): BrainTraceEvent => ({
    ts: '2026-09-15T10:20:00.000Z',
    category: 'tool',
    label,
    args: { taskId },
    result: { ok: false, error: 'manager role required' },
    isError: true,
  });

  it('names the staffing gap instead of calling the run inconclusive', () => {
    const events: BrainTraceEvent[] = [
      ...Array.from({ length: 12 }, (_, i) => create(i + 1)),
      refused('builtin_kanban_coordinate', 1),
      refused('builtin_kanban_materialize_work_items', 2),
      refused('builtin_kanban_assess_resource', 3),
    ];
    const d = computeBrainDiagnostics(events, undefined, []);
    expect(d.staffing.ticketsCreated).toBe(12);
    expect(d.staffing.dispatched).toBe(0);
    expect(d.staffing.verdict).toBe('staffing-refused');
    expect(d.likelyCause).toBe('work-filed-not-staffed');
    const report = formatBrainDiagnostics(d).join('\n');
    expect(report).toContain('Likely WORK FILED BUT NOT STAFFED — 12 ticket(s) created, 0 dispatched');
    expect(report).toContain('manager role required ×3');
    expect(report).toContain('Nobody is running the work.');
    expect(report).toContain('Staffing: 12 ticket(s) filed');
  });

  it('yields to a real model fault — a narrated call explains the missing dispatch better', () => {
    // The staffing gap is a statement about the OUTCOME; a model that never emitted a
    // call explains why there was no outcome at all, and is the thing to act on.
    const messages = [{ role: 'assistant', content: 'run tool builtin_chats_dispatch_agent with chatId is 85' } as BrainMessage];
    const d = computeBrainDiagnostics([], undefined, messages);
    expect(d.likelyCause).toBe('tool-calls-not-emitted');
  });

  it('stays healthy when the tickets were actually dispatched', () => {
    const events: BrainTraceEvent[] = [
      create(1),
      { ts: '2026-09-15T10:05:00.000Z', category: 'tool', label: 'builtin_chats_dispatch_agent', args: { taskId: 1 }, result: { ok: true, executionId: 7 } },
    ];
    const d = computeBrainDiagnostics(events, undefined, []);
    expect(d.staffing.verdict).toBe('staffed');
    expect(d.likelyCause).toBe('healthy');
  });
});

/**
 * Chat #129: "No failure signal … Nothing here needs triaging" over a run whose
 * diagnostics tool had just reported `failures: 6` — every tool call succeeded, the
 * app was still throwing on render.
 */
describe('app-errors-unresolved', () => {
  const llm: BrainTraceEvent = { ts: '', category: 'llm', label: 'llm.complete', usage: { prompt: 20000, completion: 300 } };
  const diag = (result: unknown): BrainTraceEvent => ({ ts: '', category: 'tool', label: 'canvas_read_build_diagnostics', result });
  const write: BrainTraceEvent = { ts: '', category: 'tool', label: 'canvas_write_build_file', result: { ok: true, applied: true } };

  it('is the verdict when the last diagnostics read still reported failures', () => {
    const d = computeBrainDiagnostics([llm, diag({ ok: true, failures: 2, report: 'x' }), write, llm, diag({ ok: true, failures: 6, report: 'x' })]);
    expect(d.unresolvedAppFailures).toBe(6);
    expect(d.likelyCause).toBe('app-errors-unresolved');
    expect(formatBrainDiagnostics(d)[1]).toContain('APP STILL BROKEN');
  });

  it('clears once a later read comes back clean — stale failures do not count', () => {
    const d = computeBrainDiagnostics([llm, diag({ ok: true, failures: 2, report: 'x' }), write, llm, diag({ ok: true, failures: 0, staleFailures: 2, staleReport: 'x' })]);
    expect(d.unresolvedAppFailures).toBe(0);
    expect(d.likelyCause).toBe('healthy');
  });

  it('ignores results that merely carry a failures count without a report', () => {
    const d = computeBrainDiagnostics([llm, { ts: '', category: 'tool', label: 'builtin_ci_summary', result: { ok: true, failures: 3 } }]);
    expect(d.unresolvedAppFailures).toBe(0);
  });
});

describe('memory usage and local shipping', () => {
  it('names Evermind recall and project-fact tools, and does not count a memory answer as a recall', () => {
    const d = computeBrainDiagnostics([
      { ts: '', category: 'recall', label: 'evermind.recall', result: { count: 3, blockTokens: 120 } },
      { ts: '', category: 'recall', label: 'memory.answer', result: { source: 'cache', skippedLlm: true } },
      { ts: '', category: 'tool', label: 'recall_facts', result: { ok: true } },
      { ts: '', category: 'tool', label: 'remember_fact', result: { ok: true } },
      { ts: '', category: 'learn', label: 'evermind.learn' },
    ]);
    expect(d.memoryUsage.evermindRecalls).toBe(1);
    expect(d.memoryUsage.evermindItems).toBe(3);
    expect(d.memoryUsage.evermindPromptTokens).toBe(120);
    expect(d.memoryUsage.factsRead).toBe(1);
    expect(d.memoryUsage.factsWritten).toBe(1);
    expect(d.memoryUsage.learnSteps).toBe(1);
    const report = formatBrainDiagnostics(d).join('\n');
    expect(report).toContain('BuilderForce memory: Evermind recalls 1 (3 item(s)');
    expect(report).toContain('120 prompt tok');
    expect(report).toContain('project-fact reads 1');
  });

  it('does not call a session that wrote the code unstaffed', () => {
    const d = computeBrainDiagnostics([
      { ts: '', category: 'tool', label: 'builtin_tasks_create', result: { ok: true, id: 1 } },
      { ts: '', category: 'tool', label: 'edit_file', result: { ok: true } },
      { ts: '', category: 'tool', label: 'git_commit', result: { ok: true } },
    ]);
    expect(d.sessionWork).toBe(2);
    expect(d.sessionShipped).toBe(0);
    expect(d.likelyCause).not.toBe('work-filed-not-staffed');
    expect(formatBrainDiagnostics(d).join('\n')).toContain('the session performed local work');
  });
});

describe('unbackedClaim — the one detector body behind both claim detectors', () => {
  const msg = (role: string, content: string): BrainMessage => ({ role, content } as BrainMessage);
  const toolEv = (label: string, result: unknown, isError = false): BrainTraceEvent =>
    ({ ts: '', category: 'tool', label, result, isError });

  it('regression: each detector flags its own claim without its own backing tool, and clears with it', () => {
    const save = [msg('assistant', "I've updated the roadmap file with the new IDs.")];
    const ticket = [msg('assistant', "I've filed it as a bug ticket, tracked on the board (project 11).")];
    expect(detectUnbackedWriteClaim([], save)).toBe(true);
    expect(detectUnbackedTicketClaim([], ticket)).toBe(true);
    expect(detectUnbackedWriteClaim([toolEv('write_file', { ok: true })], save)).toBe(false);
    expect(detectUnbackedTicketClaim([toolEv('builtin_tasks_create', { id: 1 })], ticket)).toBe(false);
    // The two claims and their backing tools stay separate: a file write does not back a ticket claim.
    expect(detectUnbackedTicketClaim([toolEv('write_file', { ok: true })], ticket)).toBe(true);
  });
});
