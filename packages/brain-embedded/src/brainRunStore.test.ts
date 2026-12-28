import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { shipPolicyOf, type CheckRecord } from '@builderforce/agent-tools/run-guards';

/**
 * The run's evidence ledger is fed only by the host verifier. A test stands in for it here: every ledger a run creates
 * starts with a passing check on each path in `evidenceSeed.passing` (empty = the run recorded no evidence).
 */
const evidenceSeed = vi.hoisted(() => ({ passing: [] as string[] }));
vi.mock('@builderforce/agent-tools/run-guards', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@builderforce/agent-tools/run-guards')>();
  const pass: CheckRecord = { kind: 'typecheck', name: 'tsc --noEmit', outcome: 'pass', exitCode: 0, findings: [], at: 1 };
  return {
    ...actual,
    createEvidenceLedger: (...args: Parameters<typeof actual.createEvidenceLedger>) => {
      const ledger = actual.createEvidenceLedger(...args);
      for (const path of evidenceSeed.passing) ledger.record(path, 'seeded', pass);
      return ledger;
    },
  };
});
import {
  startRun,
  subscribeRun,
  subscribeRunStore,
  getGlobalRunState,
  getRunStoreSize,
  resetBrainRunStore,
  getRunSnapshot,
  getRunTrace,
  stopRun,
} from './brainRunStore';
// `requestRunConfirm` / `resolveRunConfirm` are the run-control confirm gate, not part
// of the store's public re-export face — import them from runControl directly.
import { requestRunConfirm, resolveRunConfirm } from './runStore/runControl';
import { getCell } from './runStore/runCells';
import type { BrainStreamFn } from './brainRunStore';
import { StreamInterruptedError } from './streamChatCompletion';
import { brainRequestError } from './chatError';
import { gatewayModelWindows } from './gatewayModels';
import { windowFitTranscript } from './test/windowFitTranscript';
import { isCoderReask } from '@builderforce/run-policy';
import { isStoppedTurn } from './stoppedTurn';
import { parseMessageProvenance } from './provenance';
import { queueRunSteering } from './runSteering';
import { parseSubagentOrigin } from './runLineage';
import { newBrainRunRef } from '@builderforce/agent-run';
import { DEFAULT_TOOL_FAILURE_STREAK, parseAskUser, selectPendingAskUser, answerTextOf, thoughtTextOf, isMidTurnMetadata } from '@builderforce/agent-loop';

// These tests pin the memory-eviction contract. They assume MAX_CELLS = 50
// (see runStore/runCells.ts); update the literals if that cap changes.
const CAP = 50;

beforeEach(resetBrainRunStore);

/**
 * Step counter for a scripted model. The analysis→code hand-off re-asks the SAME turn
 * of the coder ({@link isCoderReask}), which — given the same transcript — makes the
 * same move, so that one request replays the current step instead of advancing.
 */
function scriptedSteps(): (role: string | undefined) => number {
  let step = 0;
  let lastRole: string | undefined;
  return (role) => {
    if (!isCoderReask(role, lastRole)) step += 1;
    lastRole = role;
    return step;
  };
}

describe('a user Stop keeps what it cut off', () => {
  type Sent = { role: string; content: string; metadata?: string };
  const recorder = () => {
    const sent: Sent[] = [];
    const persistence = {
      sendMessages: async (chatId: number, msgs: Sent[]) => {
        sent.push(...msgs);
        return msgs.map((m, i) => ({ id: 1000 + sent.length + i, chatId, createdAt: '', ...m }));
      },
    } as never;
    return { sent, persistence };
  };
  it.each([
    ['vscode', 'host-run:9001:fixed'],
    ['web', newBrainRunRef()],
  ] as const)('uses the %s run ID for model calls, steps and outcomes', async (entryPoint, runId) => {
    const { sent, persistence } = recorder();
    const scenario = loopsUntilStopped('direct/minimax/MiniMax-M2.7', ['Checking linked tickets.']);
    const stream = vi.fn(scenario.stream);
    const recordRunOutcome = vi.fn();
    const running = startRun(9001, {
      runId, entryPoint, resolvedSystemPrompt: 'sys',
      userTurn: 'go', stream, persistence, recordRunOutcome,
    });
    await scenario.started;
    stopRun(9001);
    await running;

    expect(stream.mock.calls[0]?.[0].metadata).toMatchObject({ runId, guestTurnId: runId });
    expect(recordRunOutcome).toHaveBeenCalledWith({ runId, outcome: 'stopped' });
    const steps = sent.filter((row) => row.role === 'tool').map((row) => JSON.parse(row.metadata!));
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.every((step) => step.runId === runId)).toBe(true);
  });

  /** A model that streams until it is stopped — the looping turn a reader ends with Stop. */
  const loopsUntilStopped = (model: string | null, deltas: string[]) => {
    let streaming!: () => void;
    const started = new Promise<void>((resolve) => { streaming = resolve; });
    const stream: BrainStreamFn = (opts, handlers) => new Promise((_resolve, reject) => {
      if (model) handlers?.onModel?.(model, 'own');
      for (const d of deltas) handlers?.onTextDelta?.(d);
      opts.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      streaming();
    });
    return { stream, started };
  };

  it('persists the partial reply with the model that was streaming, and a durable step naming it', async () => {
    const { sent, persistence } = recorder();
    const { stream, started } = loopsUntilStopped('direct/minimax/MiniMax-M2.7', ['Checking linked tickets. ', 'Checking linked tickets again.']);
    const run = startRun(4260, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', stream, persistence, userTurn: 'go' });
    await started;
    stopRun(4260);
    await run;

    const reply = sent.find((m) => m.role === 'assistant');
    expect(reply?.content).toBe('Checking linked tickets. Checking linked tickets again.');
    expect(isStoppedTurn(reply!)).toBe(true);
    expect(parseMessageProvenance(reply!)).toEqual({ model: 'direct/minimax/MiniMax-M2.7', account: 'own' });

    const step = sent.map((m) => (m.role === 'tool' ? JSON.parse(m.metadata ?? '{}') : null)).find((s) => s?.label === 'agent.stopped');
    expect(step?.args).toEqual({ model: 'direct/minimax/MiniMax-M2.7' });
    expect(step?.result).toContain('while direct/minimax/MiniMax-M2.7 was streaming');
    expect(getRunTrace(4260).some((e) => e.label === 'agent.stopped')).toBe(true);
    // The live view picks the kept reply up like any other persisted turn.
    expect(getRunSnapshot(4260).appended.some((m) => m.content === reply!.content)).toBe(true);
    expect(getRunSnapshot(4260).streamingText).toBe('');
  });

  it('keeps the text even when the gateway never named the model', async () => {
    const { sent, persistence } = recorder();
    const { stream, started } = loopsUntilStopped(null, ['1. 2. 3. NOW. 1. 2. 3.']);
    const run = startRun(4261, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', stream, persistence, userTurn: 'go' });
    await started;
    stopRun(4261);
    await run;
    const reply = sent.find((m) => m.role === 'assistant');
    expect(reply?.content).toBe('1. 2. 3. NOW. 1. 2. 3.');
    expect(isStoppedTurn(reply!)).toBe(true);
    expect(parseMessageProvenance(reply!)).toBeNull();
  });

  it('persists no reply when nothing had streamed yet, but still records the stop', async () => {
    const { sent, persistence } = recorder();
    const { stream, started } = loopsUntilStopped('xai-oauth/grok-4.6', []);
    const run = startRun(4262, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', stream, persistence, userTurn: 'go' });
    await started;
    stopRun(4262);
    await run;
    expect(sent.some((m) => m.role === 'assistant')).toBe(false);
    expect(sent.some((m) => m.role === 'tool' && JSON.parse(m.metadata ?? '{}').label === 'agent.stopped')).toBe(true);
  });
});

describe('a run that ends badly leaves a durable record', () => {
  type Sent = { role: string; content: string; metadata?: string };
  const recorder = () => {
    const sent: Sent[] = [];
    const persistence = {
      sendMessages: async (chatId: number, msgs: Sent[]) => {
        sent.push(...msgs);
        return msgs.map((m, i) => ({ id: 2000 + sent.length + i, chatId, createdAt: '', ...m }));
      },
    } as never;
    return { sent, persistence };
  };
  const stepsIn = (sent: Sent[]) =>
    sent.filter((m) => m.role === 'tool').map((m) => JSON.parse(m.metadata ?? '{}'));

  it('persists the terminal error, so a reopened chat does not just stop', async () => {
    const { sent, persistence } = recorder();
    const stream: BrainStreamFn = () => Promise.reject(new Error('Could not save the turn — network unreachable'));
    await startRun(4270, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', stream, persistence, userTurn: 'go' });

    // ONE durable error row per failure — the step that threw records it; the run's
    // unwind does not add a second copy of the same message under it.
    const failures = stepsIn(sent).filter((s) => s.isError && String(s.result).includes('network unreachable'));
    expect(failures).toHaveLength(1);
    expect(failures[0].category).toBe('error');
    // Live trace AND the durable row — the point is that the two agree.
    expect(getRunTrace(4270).filter((e) => e.isError && String(e.result).includes('network unreachable'))).toHaveLength(1);
  });

  it('records nothing extra for a user Stop — that is a clean exit, not a failure', async () => {
    const { sent, persistence } = recorder();
    let streaming!: () => void;
    const started = new Promise<void>((resolve) => { streaming = resolve; });
    const stream: BrainStreamFn = (opts) => new Promise((_r, reject) => {
      opts.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      streaming();
    });
    const run = startRun(4271, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', stream, persistence, userTurn: 'go' });
    await started;
    stopRun(4271);
    await run;
    expect(stepsIn(sent).some((s) => s.label === 'agent.run')).toBe(false);
  });
});

describe('brainRunStore cell eviction', () => {
  it('evicts least-recently-used idle cells beyond the cap', () => {
    // Subscribe-then-immediately-unsubscribe leaves each cell idle (no listener,
    // not running) and thus evictable once the cap is exceeded.
    for (let i = 1; i <= CAP + 12; i++) {
      const unsub = subscribeRun(i, () => {});
      unsub();
    }
    expect(getRunStoreSize()).toBe(CAP);
  });

  it('never evicts a cell that still has an active subscriber, even past the cap', () => {
    // Keep every subscription live: no cell is idle, so none can be evicted and
    // the store is allowed to grow past the cap rather than drop live state.
    const unsubs: Array<() => void> = [];
    for (let i = 1; i <= CAP + 10; i++) unsubs.push(subscribeRun(i, () => {}));
    expect(getRunStoreSize()).toBe(CAP + 10);
    unsubs.forEach((u) => u());
  });

  it('keeps a re-touched idle chat and evicts an older one instead (LRU recency)', () => {
    // Fill to the cap with idle cells.
    for (let i = 1; i <= CAP; i++) subscribeRun(i, () => {})();
    // Re-touch chat 1 so it becomes most-recent; chat 2 is now the oldest idle.
    subscribeRun(1, () => {})();
    // One more new cell forces a single eviction — the oldest idle (chat 2).
    subscribeRun(CAP + 1, () => {})();
    expect(getRunStoreSize()).toBe(CAP);
  });
});

describe('cross-chat run state (the session-list / dropdown indicators)', () => {
  it('reports no live chats when the store is idle', () => {
    expect(getGlobalRunState()).toEqual({ running: [], awaiting: [] });
  });

  it('does not report an idle (subscribed-but-not-running) chat as live', () => {
    // A mounted view subscribes to a chat before any run starts — the cell exists
    // but is idle, so it must not surface as running/awaiting.
    const unsub = subscribeRun(7, () => {});
    expect(getGlobalRunState()).toEqual({ running: [], awaiting: [] });
    unsub();
  });

  it('subscribeRunStore returns a working unsubscribe (no notify after teardown)', () => {
    const listener = vi.fn();
    const unsub = subscribeRunStore(listener);
    unsub();
    // Touching a cell after unsubscribe must not call the removed listener.
    subscribeRun(1, () => {})();
    expect(listener).not.toHaveBeenCalled();
  });

  it('reports a chat with a pending confirm as awaiting, not running', () => {
    // The marker's '?' half: a chat paused on a question/confirm is the actionable
    // one — it must surface in `awaiting` (and NOT in `running`) so the history row
    // draws the amber question mark, not the running dot.
    const p = requestRunConfirm(5, { name: 'write_file', args: { path: 'a.ts' } });
    expect(getGlobalRunState()).toEqual({ running: [], awaiting: [5] });
    resolveRunConfirm(5, true);
    return p;
  });

  it('reports a chat whose run PAUSED on a question as awaiting (the settled pendingQuestion)', () => {
    // A terminal ask_user ends the run: `running` is false and `pendingConfirm` is a
    // live-run gate, so the ONLY thing the cross-chat marker can key on is the cell's
    // `pendingQuestion` flag the settle wrote. Drive that flag directly and confirm it
    // lands the chat in `awaiting` (and not `running`), disjoint from a live run.
    const c = getCell(5);
    c.pendingQuestion = { messageId: 101 };
    expect(getGlobalRunState()).toEqual({ running: [], awaiting: [5] });
    // The user answers / a new run begins -> the flag clears, the chat leaves awaiting.
    c.pendingQuestion = null;
    expect(getGlobalRunState()).toEqual({ running: [], awaiting: [] });
  });

  it('an unfinished chat with NO pending question is not awaiting (finished ≠ pending)', () => {
    // The settle bug this guards: marking `pendingQuestion` on every settled reply
    // would stick '?' on every completed chat. Only a `paused` outcome may set it;
    // a plain idle cell must report nothing.
    const c = getCell(5);
    c.running = false;
    c.pendingConfirm = null;
    c.pendingQuestion = null;
    expect(getGlobalRunState()).toEqual({ running: [], awaiting: [] });
  });

  it('a confirmed chat leaves awaiting (clears once the question is answered)', () => {
    const p = requestRunConfirm(6, { name: 'write_file', args: { path: 'b.ts' } });
    expect(getGlobalRunState()).toEqual({ running: [], awaiting: [6] });
    resolveRunConfirm(6, true);
    // The confirm is resolved: the chat no longer waits on anyone.
    expect(getGlobalRunState()).toEqual({ running: [], awaiting: [] });
    return p;
  });

  it('reports an actively-running chat as running only (the sets stay disjoint)', () => {
    // A chat mid-run with no pending confirm belongs in `running`, never `awaiting` —
    // the two lists must stay disjoint or the marker precedence has nothing to rely on.
    const p = requestRunConfirm(7, { name: 'write_file', args: { path: 'c.ts' } });
    resolveRunConfirm(7, true);
    // Now run a real (trivial) run on chat 8 so `running` is set with no pending confirm.
    return p.then(() => {
      const done = startRun(8, {
    entryPoint: 'vscode',
        resolvedSystemPrompt: 'sys',
        stream: async () => ({ text: 'ok', toolCalls: [], finishReason: 'stop' }),
        persistence: { sendMessages: async () => [] },
      } as never);
      expect(getGlobalRunState()).toEqual({ running: [8], awaiting: [] });
      return done;
    });
  });
});

describe('a run has no tool-call limit — only the consecutive-failure breaker', () => {
  /**
   * A gateway that asks for one more tool call per turn, with DISTINCT arguments each
   * time (so the exact-repeat dedupe and the repeat-failure tally never see a repeat),
   * and answers in prose once it has made `calls` of them — or as soon as the loop
   * withdraws its tools.
   */
  const callsThenAnswers = (calls: number): { stream: BrainStreamFn; turns: () => number } => {
    // `turns` counts every stream() invocation, including a toolless auto-compaction
    // summarizer call the run may interleave once a long tool loop crosses the history
    // budget; `toolTurn` counts only the REAL tool-bearing turns, so the file numbering
    // below stays 1..calls regardless of how many summarizer calls land between them.
    let turns = 0;
    let toolTurn = 0;
    const stream: BrainStreamFn = async (opts) => {
      turns += 1;
      const toolless = opts.tools === undefined;
      if (toolless) return { text: 'Compressed memory of the earlier reads.', toolCalls: [], finishReason: 'stop' };
      toolTurn += 1;
      if (toolTurn > calls) return { text: 'Here is what I found.', toolCalls: [], finishReason: 'stop' };
      return { text: '', toolCalls: [{ id: `c${toolTurn}`, name: 'read_file', args: JSON.stringify({ path: `f${toolTurn}.ts` }) }], finishReason: 'tool_calls' };
    };
    return { stream, turns: () => turns };
  };

  const persistence = { sendMessages: async () => [] };
  const READ_TOOL = [{ type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } }];

  it("carries the earlier turns' tool work into a run seeded from saved history, and keeps it for the chat's next run", async () => {
    const systems: string[] = [];
    const stream: BrainStreamFn = async (opts) => {
      systems.push(String(opts.messages.find((m) => m.role === 'system')?.content ?? ''));
      return { text: 'Here is what I found.', toolCalls: [], finishReason: 'stop' };
    };
    const digest = '## Already done earlier in this chat\n- read_file({"path":"a.ts"})\n  → body';
    await startRun(4250, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys', stream, persistence,
      seed: [{ role: 'user', content: 'look at a.ts' }, { role: 'assistant', content: 'a.ts renders the bubble.' }],
      priorResearch: digest,
      userTurn: 'what does it do?',
    });
    // Same session: the transcript is still in memory, so the chat is not re-seeded —
    // but the tool rows the digest stands for never entered it, so the digest stays.
    await startRun(4250, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', stream, persistence, seed: [], userTurn: 'and the tail?' });
    expect(systems[0]).toContain(digest);
    expect(systems[systems.length - 1]).toContain(digest);
  });

  it('adds no digest to a run whose transcript was not seeded from history', async () => {
    const systems: string[] = [];
    const stream: BrainStreamFn = async (opts) => {
      systems.push(String(opts.messages.find((m) => m.role === 'system')?.content ?? ''));
      return { text: 'Hello.', toolCalls: [], finishReason: 'stop' };
    };
    await startRun(4251, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', stream, persistence, userTurn: 'hi' });
    expect(systems.every((s) => !s.includes('Already done earlier in this chat'))).toBe(true);
  });

  it('lets a long run of SUCCESSFUL calls go past every ceiling that used to exist', async () => {
    const gateway = callsThenAnswers(60);
    let executed = 0;
    await startRun(4242, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => { executed += 1; return { ok: true, content: 'body' }; },
      stream: gateway.stream,
      persistence,
      userTurn: 'read everything',
    });
    // Sixty tool turns (well past the old 25/40 caps) + the model's own final answer.
    expect(executed).toBe(60);
    expect(gateway.turns()).toBeGreaterThanOrEqual(61);
    expect(getRunTrace(4242).some((e) => (e.args as { forcedFinish?: unknown } | undefined)?.forcedFinish === true)).toBe(false);
  });

  it('stops once DEFAULT_TOOL_FAILURE_STREAK calls fail in a row, then forces one tools-free answer that names the failures', async () => {
    const gateway = callsThenAnswers(100);
    const handed: string[] = [];
    await startRun(4243, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => ({ ok: false, error: 'EACCES: permission denied' }),
      stream: async (opts, cb) => {
        const last = opts.messages[opts.messages.length - 1];
        if (opts.tools === undefined && last?.role === 'user') handed.push(String(last.content));
        return gateway.stream(opts, cb);
      },
      persistence,
      userTurn: 'read everything',
    });
    // Five failing tool turns, then the closing synthesis with tools withdrawn.
    expect(gateway.turns()).toBe(DEFAULT_TOOL_FAILURE_STREAK + 1);
    expect(handed[0]).toContain(`last ${DEFAULT_TOOL_FAILURE_STREAK} tool calls all failed`);
    const trace = getRunTrace(4243);
    expect(trace.some((e) => (e.args as { forcedFinish?: unknown } | undefined)?.forcedFinish === true)).toBe(true);
    // The forced answer spoke, so the run ends with a reply and no error.
    expect(getRunSnapshot(4243).error).toBe('');
  });

  it('a success in between resets the streak, so a run with scattered failures keeps going', async () => {
    const gateway = callsThenAnswers(20);
    let n = 0;
    await startRun(4244, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      // Four failures, one success, four failures, one success, … — never five in a row.
      runTool: async () => (++n % 5 === 0 ? { ok: true, content: 'body' } : { ok: false, error: 'flaky' }),
      stream: gateway.stream,
      persistence,
      userTurn: 'read everything',
    });
    expect(gateway.turns()).toBe(21);
    expect(getRunTrace(4244).some((e) => (e.args as { forcedFinish?: unknown } | undefined)?.forcedFinish === true)).toBe(false);
  });
});

describe('analysis first, then the strongest coder writes the code', () => {
  const persistence = { sendMessages: async () => [] };
  const TOOLS = [
    { type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } },
    { type: 'function' as const, function: { name: 'edit_file', description: 'edit', parameters: {} } },
  ];

  it('plans on the tenant order, and re-asks the first code change of the coding model', async () => {
    const roles: string[] = [];
    let turn = 0;
    await startRun(5101, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: TOOLS,
      runTool: async () => ({ ok: true, content: 'ok' }),
      stream: async (opts) => {
        turn += 1;
        roles.push(String(opts.role));
        if (opts.tools === undefined || turn > 3) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
        if (turn === 1) return { text: '', toolCalls: [{ id: 'c1', name: 'read_file', args: JSON.stringify({ path: 'a.ts' }) }], finishReason: 'tool_calls', resolvedModel: 'direct/qwen/qwen3.8-max' };
        return { text: '', toolCalls: [{ id: `c${turn}`, name: 'edit_file', args: JSON.stringify({ path: 'a.ts', old: 'x', new: 'y' }) }], finishReason: 'tool_calls', resolvedModel: turn === 2 ? 'direct/qwen/qwen3.8-max' : 'claude-opus-5' };
      },
      persistence,
      userTurn: 'fix a.ts',
    });
    // Reading is analysis; the planner's edit is discarded and re-asked as code, and
    // the run stays on the coder from then on.
    expect(roles.slice(0, 3)).toEqual(['plan', 'plan', 'code']);
    expect(roles.slice(3).every((r) => r === 'code')).toBe(true);
    expect(getRunTrace(5101).filter((e) => e.label === 'llm.role_handoff')).toHaveLength(1);
  });

  it('reports how the CODER did, so the next run picks its coder on evidence', async () => {
    const reported: unknown[] = [];
    let turn = 0;
    await startRun(5103, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: TOOLS,
      runTool: async () => ({ ok: true, content: 'ok' }),
      reportOutcome: async (o) => { reported.push(o); },
      stream: async (opts) => {
        turn += 1;
        if (opts.tools === undefined || turn > 2) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
        // Turn 1: the planner reaches for an edit; turn 2: the hand-off re-asks the coder.
        return { text: '', toolCalls: [{ id: `c${turn}`, name: 'edit_file', args: JSON.stringify({ path: 'a.ts', old: 'x', new: 'y' }) }], finishReason: 'tool_calls', resolvedModel: opts.role === 'code' ? 'claude-opus-5' : 'direct/qwen/qwen3.8-max' };
      },
      persistence,
      userTurn: 'fix a.ts',
    });
    expect(reported).toHaveLength(1);
    expect(reported[0]).toMatchObject({ model: 'claude-opus-5', role: 'code', source: 'ide', terminalStatus: 'completed', merged: false });
  });

  it('hands the coder a brief naming the planned edit, so it acts instead of re-analysing (chat #133)', async () => {
    const briefs: string[] = [];
    let turn = 0;
    await startRun(5104, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: TOOLS,
      runTool: async () => ({ ok: true, content: 'ok' }),
      stream: async (opts) => {
        turn += 1;
        const last = opts.messages[opts.messages.length - 1];
        if (opts.role === 'code' && last?.role === 'user' && String(last.content).startsWith('HAND-OFF')) briefs.push(String(last.content));
        if (opts.tools === undefined || turn > 2) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
        return { text: 'The StatTile goes in adminShared.', toolCalls: [{ id: `c${turn}`, name: 'edit_file', args: JSON.stringify({ path: 'adminShared.tsx', old: 'x', new: 'StatTile' }) }], finishReason: 'tool_calls' };
      },
      persistence,
      userTurn: 'add the StatTile',
    });
    expect(briefs).toHaveLength(1);
    expect(briefs[0]).toContain('The StatTile goes in adminShared.');
    expect(briefs[0]).toContain('edit_file');
    expect(briefs[0]).toContain('adminShared.tsx');
    // The brief rides the one re-ask; it never becomes part of the chat's transcript.
    expect(getRunSnapshot(5104).appended.some((m) => String(m?.content ?? '').startsWith('HAND-OFF'))).toBe(false);
  });

  it('a later run in a chat that already coded starts like any run — one rule, whatever the chat history (chat #5739)', async () => {
    const roles: string[] = [];
    let turn = 0;
    const stream: BrainStreamFn = async (opts) => {
      turn += 1;
      roles.push(String(opts.role));
      if (opts.tools === undefined || turn !== 1) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      return { text: '', toolCalls: [{ id: 'c1', name: 'edit_file', args: JSON.stringify({ path: 'a.ts', old: 'x', new: 'y' }) }], finishReason: 'tool_calls' };
    };
    await startRun(5105, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', tools: TOOLS, runTool: async () => ({ ok: true, content: 'ok' }), stream, persistence, userTurn: 'fix a.ts' });
    roles.length = 0;
    await startRun(5105, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', tools: TOOLS, runTool: async () => ({ ok: true, content: 'ok' }), stream, persistence, userTurn: 'continue' });
    expect(roles[0]).toBe('plan');
  });

  it('a model pinned by the user writes its own code — no hand-off', async () => {
    const roles: string[] = [];
    let turn = 0;
    await startRun(5102, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: TOOLS,
      model: 'direct/qwen/qwen3.8-max',
      modelStrict: true,
      runTool: async () => ({ ok: true, content: 'ok' }),
      stream: async (opts) => {
        turn += 1;
        roles.push(String(opts.role));
        if (opts.tools === undefined || turn > 1) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
        return { text: '', toolCalls: [{ id: 'c1', name: 'edit_file', args: JSON.stringify({ path: 'a.ts', old: 'x', new: 'y' }) }], finishReason: 'tool_calls' };
      },
      persistence,
      userTurn: 'fix a.ts',
    });
    expect(roles[0]).toBe('plan');
    expect(getRunTrace(5102).some((e) => e.label === 'llm.role_handoff')).toBe(false);
  });
});

describe('a model that breaks mid-answer (the "Grok starts and then stops" run)', () => {
  const persistence = { sendMessages: async () => [] };
  const READ_TOOL = [{ type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } }];

  it('retries the turn once on another connected model instead of ending the run', async () => {
    const excluded: Array<string[] | undefined> = [];
    await startRun(5201, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => ({ ok: true, content: 'ok' }),
      stream: async (opts) => {
        excluded.push(opts.excludeModels);
        if (excluded.length === 1) throw new StreamInterruptedError('the model failed mid-answer: overloaded', 'xai-oauth/grok-4.5');
        return { text: 'Here is the answer.', toolCalls: [], finishReason: 'stop' };
      },
      persistence,
      userTurn: 'explain a.ts',
    });
    expect(excluded).toEqual([undefined, ['xai-oauth/grok-4.5']]);
    expect(getRunTrace(5201).some((e) => e.label === 'llm.stream_interrupted')).toBe(true);
    expect(getRunSnapshot(5201).error).toBe('');
  });

  it('leaves a model that broke out of every LATER turn of the run, not just the retry (chat #105)', async () => {
    // Excluding it for the retry alone sent the next turn straight back to it: Grok broke
    // and was retried on eighteen separate turns of one run.
    const excluded: Array<string[] | undefined> = [];
    await startRun(5291, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => ({ ok: true, content: 'ok' }),
      stream: async (opts) => {
        excluded.push(opts.excludeModels);
        if (excluded.length === 1) throw new StreamInterruptedError('the model got stuck repeating itself', 'xai-oauth/grok-4.6');
        if (excluded.length === 2) return { text: '', toolCalls: [{ id: 'c1', name: 'read_file', args: JSON.stringify({ path: 'a.ts' }) }], finishReason: 'tool_calls' };
        return { text: 'Here is the answer.', toolCalls: [], finishReason: 'stop' };
      },
      persistence,
      userTurn: 'explain a.ts',
    });
    expect(excluded).toEqual([undefined, ['xai-oauth/grok-4.6'], ['xai-oauth/grok-4.6']]);
  });

  it('does not route around a model the user pinned', async () => {
    let calls = 0;
    await startRun(5202, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      model: 'xai-oauth/grok-4.5',
      modelStrict: true,
      runTool: async () => ({ ok: true, content: 'ok' }),
      stream: async () => {
        calls += 1;
        throw new StreamInterruptedError('the model failed mid-answer: overloaded', 'xai-oauth/grok-4.5');
      },
      persistence,
      userTurn: 'explain a.ts',
    });
    expect(calls).toBe(1);
    expect(getRunSnapshot(5202).error).not.toBe('');
  });
});

describe('the re-read loop guard', () => {
  const persistence = { sendMessages: async () => [] };
  const READ_TOOL = [{ type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } }];

  /**
   * A model that keeps reading ONE file at shifting offsets — the pattern the
   * exact-repeat dedupe cannot see, and the one that circles without producing a
   * change. It gives up on its own after six reads: the run has no step cap to end
   * it, and the advisory it earns is advice, not a stop.
   */
  const rereadsOneFile = (path: string): BrainStreamFn => {
    let turn = 0;
    return async (opts) => {
      turn += 1;
      if (opts.tools === undefined || turn > 6) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      return {
        text: '',
        toolCalls: [{ id: `c${turn}`, name: 'read_file', args: JSON.stringify({ path, offset: turn * 100 }) }],
        finishReason: 'tool_calls',
      };
    };
  };

  it('warns the model inside the tool result once it starts circling one file', async () => {
    const seen: string[] = [];
    // ONE closure for the whole run: rebuilding it per call would reset its offset
    // counter, turning the reads into EXACT repeats that the older dedupe already
    // catches — and so testing the wrong guard entirely.
    const model = rereadsOneFile('a.css');
    await startRun(4301, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => ({ ok: true, content: 'body' }),
      stream: async (opts, cb) => {
        // Capture what the model is actually handed back for each tool call.
        for (const m of opts.messages) if (m.role === 'tool') seen.push(String(m.content));
        return model(opts, cb);
      },
      persistence,
      userTurn: 'reduce the height',
    });
    const advised = seen.filter((c) => c.includes('read') && c.includes('times in this run'));
    expect(advised.length).toBeGreaterThan(0);
    expect(seen.some((c) => c.includes('STOP RE-READING'))).toBe(true);
  });

  it('leaves a run that reads DIFFERENT files alone', async () => {
    const seen: string[] = [];
    let turn = 0;
    await startRun(4302, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => ({ ok: true, content: 'body' }),
      stream: async (opts) => {
        for (const m of opts.messages) if (m.role === 'tool') seen.push(String(m.content));
        turn += 1;
        if (opts.tools === undefined || turn > 6) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
        return {
          text: '',
          toolCalls: [{ id: `c${turn}`, name: 'read_file', args: JSON.stringify({ path: `file-${turn}.css` }) }],
          finishReason: 'tool_calls',
        };
      },
      persistence,
      userTurn: 'survey the styles',
    });
    expect(seen.some((c) => c.includes('times in this run'))).toBe(false);
    expect(seen.some((c) => c.includes('STOP RE-READING'))).toBe(false);
  });
});

describe('live run activity (the animated in-flight indicator)', () => {
  const persistence = { sendMessages: async () => [] };

  it('publishes the tool step WHILE it runs, and clears it when the run ends', async () => {
    const phases: string[] = [];
    const unsubscribe = subscribeRun(4401, () => {
      const a = getRunSnapshot(4401).activity;
      const key = a ? `${a.phase}:${a.label ?? ''}` : 'idle';
      if (phases[phases.length - 1] !== key) phases.push(key);
    });

    let turn = 0;
    await startRun(4401, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: [{ type: 'function', function: { name: 'search_code', description: 's', parameters: {} } }],
      runTool: async () => {
        // Observed from INSIDE the call: the whole point is that the step is visible
        // while it is executing, not once it has settled into the trace.
        const live = getRunSnapshot(4401).activity;
        expect(live?.phase).toBe('tool');
        expect(live?.label).toBe('search_code');
        expect(live?.detail).toBe('Board one-pager');
        return { ok: true };
      },
      stream: async (opts) => {
        turn += 1;
        if (opts.tools === undefined || turn > 1) return { text: 'Found it.', toolCalls: [], finishReason: 'stop' };
        return {
          text: '',
          toolCalls: [{ id: 'c1', name: 'search_code', args: JSON.stringify({ query: 'Board one-pager' }) }],
          finishReason: 'tool_calls',
        };
      },
      persistence,
      userTurn: 'find the board card',
    });
    unsubscribe();

    expect(phases).toContain('thinking:');
    expect(phases).toContain('tool:search_code');
    // A finished run must never leave an indicator claiming work is in flight.
    expect(phases[phases.length - 1]).toBe('idle');
    expect(getRunSnapshot(4401).activity).toBeNull();
  });

  it('flips to `writing` on the first streamed token', async () => {
    let sawWriting = false;
    await startRun(4402, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      stream: async (_opts, cb) => {
        cb?.onTextDelta?.('Hel');
        sawWriting = getRunSnapshot(4402).activity?.phase === 'writing';
        return { text: 'Hello', toolCalls: [], finishReason: 'stop' };
      },
      persistence,
      userTurn: 'Explain this project',
    });
    expect(sawWriting).toBe(true);
  });
});

describe('a bare "Fix" after an unfinished proposal', () => {
  const persistence = { sendMessages: async () => [] };
  const PROPOSAL = "I found the exact issue but hit the tool-call budget before applying the edit — so nothing has been changed on disk yet. Re-run me and I'll apply the edit.";

  /**
   * Capture the directives the model was actually handed: the system prompt AND the
   * per-turn context block. With the B1 stable-prefix lever on (the default), a volatile
   * directive like this one rides the turn context, not the cached system prefix.
   */
  function captureSystem() {
    const seen: string[] = [];
    const stream: BrainStreamFn = async (opts) => {
      seen.push(opts.messages.map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n\n'));
      return { text: 'ok', toolCalls: [], finishReason: 'stop' };
    };
    return { stream, seen };
  }

  it('tells the run to carry out the previous proposal instead of asking what to fix', async () => {
    const { stream, seen } = captureSystem();
    await startRun(4501, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      seed: [
        { role: 'user', content: 'reduce the height of the scrolling box on mobile' },
        { role: 'assistant', content: PROPOSAL },
      ],
      stream,
      persistence,
      userTurn: 'Fix',
    });
    expect(seen[0]).toMatch(/bare directive/i);
    expect(seen[0]).toMatch(/do NOT ask the user what to fix/i);
  });

  it('leaves a normal turn alone', async () => {
    const { stream, seen } = captureSystem();
    await startRun(4502, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      seed: [{ role: 'assistant', content: PROPOSAL }],
      stream,
      persistence,
      userTurn: 'Actually, use 56vh instead and only below 900px',
    });
    expect(seen[0]).not.toMatch(/bare directive/i);
  });

  it('does not fire when the previous turn had nothing outstanding', async () => {
    // "Fix" after a COMPLETED turn is genuinely ambiguous, and inventing a referent
    // for it would be worse than the model asking.
    const { stream, seen } = captureSystem();
    await startRun(4503, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      seed: [{ role: 'assistant', content: 'Done — the cap is now min(56vh, 480px) and the tests pass.' }],
      stream,
      persistence,
      userTurn: 'Fix',
    });
    expect(seen[0]).not.toMatch(/bare directive/i);
  });
});

describe('a run that ships its change closes its own ticket', () => {
  const persistence = { sendMessages: async () => [] };
  const TICKET = [{ kind: 'task', ref: '2394', status: 'in_review', exists: true }];

  const SHIP_TOOLS = ['edit_file', 'run_command', 'git_status'].map((name) => ({
    type: 'function' as const,
    function: { name, description: name, parameters: {} },
  }));
  afterEach(() => { evidenceSeed.passing = []; });

  /** A run that edits a file, then commits + pushes, then checks git status. */
  function shippingRun(statusOutput: string) {
    const calls: { name: string; args: unknown }[] = [];
    const nextStep = scriptedSteps();
    const stream: BrainStreamFn = async (opts) => {
      const turn = nextStep(opts.role);
      if (opts.tools === undefined) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      const plan = [
        { name: 'edit_file', args: { path: 'a.css', old_string: 'x', new_string: 'y' } },
        { name: 'run_command', args: { command: 'git add -A && git commit -m "x" && git push' } },
        { name: 'git_status', args: {} },
      ][turn - 1];
      if (!plan) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      return { text: '', toolCalls: [{ id: `c${turn}`, name: plan.name, args: JSON.stringify(plan.args) }], finishReason: 'tool_calls' };
    };
    const runTool = async (name: string, args: unknown) => {
      calls.push({ name, args });
      // The delta mint yields the run's OWN ticket; the deterministic finish closes THAT one
      // (deltaTicketId), not a separately-listed ticket.
      if (name === 'builtin_tickets_from_delta') return { ok: true, taskId: 2394 };
      if (name === 'builtin_chats_list_tickets') return TICKET;
      if (name === 'git_status') return { ok: true, action: 'status', output: statusOutput };
      return { ok: true };
    };
    return { stream, runTool, calls };
  }

  it('moves the linked in_review ticket to done once passing evidence covers the change, with the reason on the step', async () => {
    // The host verifier recorded a passing check on the file the run changed.
    evidenceSeed.passing = ['/repo/a.css'];
    const { stream, runTool, calls } = shippingRun('## main...origin/main');
    await startRun(4601, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      projectId: 11,
      tools: SHIP_TOOLS,
      runTool,
      stream,
      persistence,
      userTurn: 'reduce the height and push to main',
    });
    // The TOOL receives only the status change...
    const done = calls.find((c) => c.name === 'builtin_tasks_update' && (c.args as { status?: string }).status === 'done');
    expect(done).toBeDefined();
    expect(done!.args).toMatchObject({ id: 2394, status: 'done' });
    // ...while the recorded STEP carries why, so a ticket that closed itself is never
    // an unexplained status change in the board's history.
    const step = getRunTrace(4601).find(
      (e) => e.label === 'builtin_tasks_update' && (e.args as { status?: string })?.status === 'done',
    );
    expect(step?.args).toMatchObject({ id: 2394, status: 'done', auto: true, reason: 'shipped-to-base-branch' });
  });

  it('holds the shipped ticket in review when the run recorded no verification evidence', async () => {
    const { stream, runTool, calls } = shippingRun('## main...origin/main');
    await startRun(4603, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      projectId: 11,
      tools: SHIP_TOOLS,
      runTool,
      stream,
      persistence,
      userTurn: 'reduce the height and push to main',
    });
    // Shipping is not verification: nothing moves to done...
    expect(calls.some((c) => c.name === 'builtin_tasks_update' && (c.args as { status?: string }).status === 'done')).toBe(false);
    // ...and the run says why instead of closing the ticket silently.
    const held = getRunTrace(4603).find((e) => e.label === 'run.close_out_held');
    expect(held?.args).toMatchObject({ reason: 'unverified' });
  });

  it('leaves the ticket in review when the work stayed on a branch', async () => {
    evidenceSeed.passing = ['/repo/a.css'];
    const { stream, runTool, calls } = shippingRun('## feature/x...origin/feature/x');
    await startRun(4602, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      projectId: 11,
      tools: SHIP_TOOLS,
      runTool,
      stream,
      persistence,
      userTurn: 'reduce the height and push the branch',
    });
    expect(calls.some((c) => c.name === 'builtin_tasks_update' && (c.args as { status?: string }).status === 'done')).toBe(false);
  });
});

describe('a local run is its own reviewer: it ships its change instead of parking it at 75%', () => {
  const persistence = { sendMessages: async () => [] };
  // The project's standing rule (PRD 48): these runs push the base branch, so their policy says so.
  const shipPolicy = shipPolicyOf('commit_push', 'project_settings');
  const TICKET = [{ kind: 'task', ref: '2466', status: 'in_review', exists: true }];
  const IDE_TOOLS = ['edit_file', 'git_status', 'git_diff', 'git_commit', 'git_push', 'run_command'].map((name) => ({
    type: 'function' as const,
    function: { name, description: name, parameters: {} },
  }));

  /** A scripted model: each entry is one turn — a tool call, or final text. */
  function scripted(turns: Array<{ name: string; args: unknown } | string>) {
    const calls: { name: string; args: unknown }[] = [];
    const systems: string[] = [];
    const nextStep = scriptedSteps();
    const stream: BrainStreamFn = async (opts) => {
      const sys = opts.messages.find((m) => m.role === 'system');
      if (sys && typeof sys.content === 'string') systems.push(sys.content);
      if (opts.tools === undefined) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      const turn = nextStep(opts.role);
      const t = turns[turn - 1] ?? 'Done.';
      if (typeof t === 'string') return { text: t, toolCalls: [], finishReason: 'stop' };
      return { text: '', toolCalls: [{ id: `c${turn}`, name: t.name, args: JSON.stringify(t.args) }], finishReason: 'tool_calls' };
    };
    const runTool = async (name: string, args: unknown) => {
      calls.push({ name, args });
      // The delta mint yields the run's OWN ticket; the deterministic finish closes THAT one
      // (deltaTicketId), not a separately-listed ticket.
      if (name === 'builtin_tickets_from_delta') return { ok: true, taskId: 2466 };
      if (name === 'builtin_chats_list_tickets') return TICKET;
      if (name === 'git_push') return { ok: true, action: 'push', output: 'Pushed main to origin\n## main...origin/main' };
      return { ok: true };
    };
    return { stream, runTool, calls, systems };
  }
  const doneUpdate = (calls: { name: string; args: unknown }[]) =>
    calls.find((c) => c.name === 'builtin_tasks_update' && (c.args as { status?: string }).status === 'done');
  // The host verifier passed the files these runs change: the close-out's verification.
  beforeEach(() => { evidenceSeed.passing = ['/repo/src/a.ts', '/repo/src/b.ts']; });
  afterEach(() => { evidenceSeed.passing = []; });

  it('tells a session that can commit and push its ship policy (the default when the host sends none)', async () => {
    const { stream, runTool, systems } = scripted(['Nothing to change.']);
    await startRun(4801, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', projectId: 11, tools: IDE_TOOLS, runTool, stream, persistence, userTurn: 'fix the deep link' });
    expect(systems[0]).toContain('SHIP POLICY');
    expect(systems[0]).toContain("The project's ship policy is unset");
  });

  it('sends back a turn that edited and stopped, and the verified push closes the ticket', async () => {
    // The measured chat #103 shape: edit, report, stop — with the edit uncommitted and
    // its delta ticket parked in review. The loop re-prompts once; the model ships.
    const { stream, runTool, calls } = scripted([
      { name: 'edit_file', args: { path: 'src/a.ts', old_string: 'x', new_string: 'y' } },
      'I fixed the deep link in src/a.ts.',
      { name: 'git_commit', args: { message: 'fix deep link', paths: ['src/a.ts'], allowBaseBranch: true } },
      { name: 'git_push', args: { allowBaseBranch: true } },
      'Shipped as abc123 — pushed to main.',
    ]);
    await startRun(4802, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', projectId: 11, tools: IDE_TOOLS, runTool, stream, persistence, userTurn: 'fix the deep link', shipPolicy });
    expect(getRunTrace(4802).some((e) => e.label === 'loop.recover_unshipped_change')).toBe(true);
    expect(calls.some((c) => c.name === 'git_push')).toBe(true);
    // The push's own status is the verification — no separate git_status was needed.
    expect(doneUpdate(calls)?.args).toMatchObject({ id: 2466, status: 'done' });
  });

  it('does not re-prompt when the user said not to commit', async () => {
    const { stream, runTool, calls } = scripted([
      { name: 'edit_file', args: { path: 'src/a.ts', old_string: 'x', new_string: 'y' } },
      'Edited src/a.ts; left uncommitted as asked.',
    ]);
    await startRun(4803, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', projectId: 11, tools: IDE_TOOLS, runTool, stream, persistence, userTurn: "fix the deep link but don't commit", shipPolicy });
    expect(getRunTrace(4803).some((e) => e.label === 'loop.recover_unshipped_change')).toBe(false);
    expect(doneUpdate(calls)).toBeUndefined();
  });

  it("never lets an EARLIER run's push close a LATER run's unshipped ticket", async () => {
    // The trace is a per-chat window spanning every run in the session. Reading all of
    // it, the second run below found the first run's push-to-main and closed a ticket
    // whose change was still sitting uncommitted on disk.
    const first = scripted([
      { name: 'edit_file', args: { path: 'src/a.ts', old_string: 'x', new_string: 'y' } },
      { name: 'git_commit', args: { message: 'a', paths: ['src/a.ts'], allowBaseBranch: true } },
      { name: 'git_push', args: { allowBaseBranch: true } },
      'Shipped.',
    ]);
    await startRun(4804, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', projectId: 11, tools: IDE_TOOLS, runTool: first.runTool, stream: first.stream, persistence, userTurn: 'fix a and push', shipPolicy });
    expect(doneUpdate(first.calls)).toBeDefined();

    const second = scripted([
      { name: 'edit_file', args: { path: 'src/b.ts', old_string: 'x', new_string: 'y' } },
      'Edited src/b.ts; left uncommitted as asked.',
    ]);
    await startRun(4804, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', projectId: 11, tools: IDE_TOOLS, runTool: second.runTool, stream: second.stream, persistence, userTurn: "now tweak b, don't commit", shipPolicy });
    expect(doneUpdate(second.calls)).toBeUndefined();
  });
});

describe('what the model is handed for a large read (chat #99, the loop that never edited)', () => {
  const persistence = { sendMessages: async () => [] };
  const TOOLS = [
    { type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } },
    { type: 'function' as const, function: { name: 'builtin_tickets_from_delta', description: 'record', parameters: {} } },
  ];
  const bigContent = Array.from({ length: 800 }, (_, i) => `line ${i + 1} ${'x'.repeat(60)}`).join('\n');

  it('pages a big read_file by LINE and keeps the continuation offset in front of the model', async () => {
    const seen: string[] = [];
    let turn = 0;
    await startRun(4701, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: TOOLS,
      runTool: async () => ({ ok: true, path: 'api/src/ChatTicketService.ts', content: bigContent, truncated: false, totalLines: 800, offset: 1 }),
      stream: async (opts) => {
        for (const m of opts.messages) if (m.role === 'tool') seen.push(String(m.content));
        turn += 1;
        if (turn > 1 || opts.tools === undefined) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
        return { text: '', toolCalls: [{ id: 'c1', name: 'read_file', args: JSON.stringify({ path: 'api/src/ChatTicketService.ts' }) }], finishReason: 'tool_calls' };
      },
      persistence,
      userTurn: 'fix the deep link',
    });
    const handed = JSON.parse(seen[0]) as Record<string, unknown>;
    // Structured, parseable, and honest about where it stopped: the old cap cut the JSON
    // mid-line and dropped these fields entirely.
    expect(handed.truncated).toBe(true);
    expect(handed.totalLines).toBe(800);
    expect(String(handed.note)).toMatch(/offset \d+ to continue/);
    expect(String(handed.content).split('\n').every((l) => /^line \d+ x+$/.test(l))).toBe(true);
  });

  it('re-serves an exact re-read from the run cache once compaction has removed its result (chat #101)', async () => {
    // Enough big reads (each paged down to READ_FILE_RESULT_CHARS ≈ 4k tokens) to clear
    // the 64k-token history budget with room to spare — "a dozen-plus file windows", per
    // workingTranscript.ts's own budget comment.
    const READS = 16;
    const executed: string[] = [];
    /** The tool messages the model was handed on each tool-bearing turn. */
    const handed: string[][] = [];
    let turn = 0;
    const readOf = (i: number) => JSON.stringify({ path: `f${i}.ts` });
    await startRun(4703, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: TOOLS,
      runTool: async (_name, args) => {
        const path = String((args as { path: string }).path);
        executed.push(path);
        return { ok: true, path, content: bigContent, truncated: false, totalLines: 800, offset: 1 };
      },
      stream: async (opts) => {
        // A tool-less completion is the compaction summarizer (or the forced final).
        if (opts.tools === undefined) return { text: 'Compressed memory of the earlier reads.', toolCalls: [], finishReason: 'stop' };
        turn += 1;
        handed.push(opts.messages.filter((m) => m.role === 'tool').map((m) => String(m.content)));
        // 16 big (paged-to-16k-char) reads push the transcript past the 64k-token history
        // budget; the 17th turn asks for the FIRST file again, whose result has by then
        // been compacted away.
        if (turn <= READS) return { text: '', toolCalls: [{ id: `c${turn}`, name: 'read_file', args: readOf(turn) }], finishReason: 'tool_calls' };
        if (turn === READS + 1) return { text: '', toolCalls: [{ id: `c${turn}`, name: 'read_file', args: readOf(1) }], finishReason: 'tool_calls' };
        return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      },
      persistence,
      userTurn: 'fix the deep link',
    });
    // The disk was read once per file — the repeat was answered from the cache.
    expect(executed).toEqual(Array.from({ length: READS }, (_, i) => `f${i + 1}.ts`));
    expect(getRunTrace(4703).some((e) => e.label === 'context.compacted')).toBe(true);
    // And what the model saw on the turn after was the CONTENT, not a stub pointing at
    // a message it could no longer see.
    const afterReplay = handed[READS + 1] ?? [];
    const replayed = afterReplay.find((m) => m.includes('Replayed from this run'));
    expect(replayed).toBeDefined();
    const parsed = JSON.parse(replayed!) as { content: string; path: string; note: string };
    expect(parsed.path).toBe('f1.ts');
    expect(parsed.content.startsWith('line 1 ')).toBe(true);
    expect(afterReplay.some((m) => m.includes('already in the conversation above'))).toBe(false);
  });

  it('still stubs an exact re-read after an unrelated ticket write (the dedupe used to be wiped)', async () => {
    const executed: string[] = [];
    let turn = 0;
    const read = JSON.stringify({ path: 'a.css' });
    await startRun(4702, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: TOOLS,
      runTool: async (name) => { executed.push(name); return { ok: true, content: 'body' }; },
      stream: async (opts) => {
        turn += 1;
        if (opts.tools === undefined) return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
        if (turn === 1) return { text: '', toolCalls: [{ id: 'c1', name: 'read_file', args: read }], finishReason: 'tool_calls' };
        if (turn === 2) return { text: '', toolCalls: [{ id: 'c2', name: 'builtin_tickets_from_delta', args: JSON.stringify({ chatId: 99 }) }], finishReason: 'tool_calls' };
        if (turn === 3) return { text: '', toolCalls: [{ id: 'c3', name: 'read_file', args: read }], finishReason: 'tool_calls' };
        return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      },
      persistence,
      userTurn: 'reduce the height',
    });
    expect(executed.filter((n) => n === 'read_file')).toHaveLength(1);
  });
});

describe('a turn that hands the user the commands it holds the tools for', () => {
  const persistence = { sendMessages: async () => [] };
  /** The IDE surface's real shape: it can edit AND it can run. */
  const IDE_TOOLS = [
    { type: 'function' as const, function: { name: 'edit_file', description: 'edit', parameters: {} } },
    { type: 'function' as const, function: { name: 'run_command', description: 'run a shell command', parameters: {} } },
  ];

  /**
   * The measured shape (VS Code chat #100): the model edits, then closes the run by
   * telling the user to verify it. Every existing detector reads that as a finished
   * answer, so the run ended with the change unverified and the user holding a list.
   */
  const editsThenHandsOff = (): { stream: BrainStreamFn; nudges: () => string[] } => {
    let turn = 0;
    const nudges: string[] = [];
    const stream: BrainStreamFn = async (opts) => {
      turn += 1;
      for (const m of opts.messages) {
        if (m.role === 'user' && String(m.content).includes('telling the USER to run commands')) {
          nudges.push(String(m.content));
        }
      }
      if (turn === 1) {
        return {
          text: '',
          toolCalls: [{ id: 'e1', name: 'edit_file', args: JSON.stringify({ path: 'boardRoutes.ts', find: 'a', replace: 'b' }) }],
          finishReason: 'tool_calls',
        };
      }
      // Every turn from here hands the work back — the model does not take the hint,
      // which is what makes the recovery budget observable.
      return {
        text: 'I applied the fix to boardRoutes.ts.\n\nNext steps:\n1. Run `pnpm --filter builderforce-api type-check`\n2. Commit and push the change\n',
        toolCalls: [],
        finishReason: 'stop',
      };
    };
    return { stream, nudges: () => nudges };
  };

  it('re-prompts it instead of accepting it as the final answer', async () => {
    const { stream, nudges } = editsThenHandsOff();
    await startRun(4801, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: IDE_TOOLS,
      runTool: async () => ({ ok: true }),
      stream,
      persistence,
      userTurn: 'Fix the type errors',
    });
    expect(nudges().length).toBeGreaterThan(0);
    expect(nudges()[0]).toContain('run_command');
    const trace = getRunTrace(4801);
    expect(trace.some((e) => e.label === 'loop.recover_handed_off_work')).toBe(true);
  });

  it('leaves it alone when the run had no way to run anything', async () => {
    // The web Brain: file/shell tools absent. Telling the user to run the build is
    // then a limit being reported, and re-prompting would only produce an apology.
    const { stream, nudges } = editsThenHandsOff();
    await startRun(4802, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: [{ type: 'function' as const, function: { name: 'builtin_tasks_create', description: 'create', parameters: {} } }],
      runTool: async () => ({ ok: true }),
      stream: async (opts, cb) => {
        // Skip the edit turn — this surface has no editor; go straight to the handoff.
        const out = await stream(opts, cb);
        return out.toolCalls.length
          ? { text: 'I applied the fix.\n\nNext steps:\n1. Run `pnpm build`\n', toolCalls: [], finishReason: 'stop' }
          : out;
      },
      persistence,
      userTurn: 'Fix the type errors',
    });
    expect(nudges()).toHaveLength(0);
    expect(getRunTrace(4802).some((e) => e.label === 'loop.recover_handed_off_work')).toBe(false);
  });

  it('leaves a QUESTION alone — the commands are the answer to "how do I…"', async () => {
    const { stream, nudges } = editsThenHandsOff();
    await startRun(4803, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: IDE_TOOLS,
      runTool: async () => ({ ok: true }),
      stream,
      persistence,
      userTurn: 'How do I run the API type-check locally?',
    });
    expect(nudges()).toHaveLength(0);
  });
});

describe('ask_user — a question is a REPLY, and the run ends on it', () => {
  const READ_TOOL = [{ type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } }];

  /** Captures what the run persisted, so a test can read the reply the user was shown. */
  const recorder = () => {
    const sent: string[] = [];
    return {
      sent,
      persistence: {
        sendMessages: async (_chatId: number, msgs: Array<{ role: string; content: string }>) => {
          for (const m of msgs) if (m.role === 'assistant') sent.push(m.content);
          return [];
        },
      },
    };
  };

  it('advertises the tool wherever a tool call can be made at all', async () => {
    const advertised: string[][] = [];
    const rec = recorder();
    await startRun(4401, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => ({ ok: true }),
      stream: async (opts) => {
        advertised.push((opts.tools ?? []).map((t) => t.function.name));
        return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      },
      persistence: rec.persistence,
      userTurn: 'have a look',
    });
    expect(advertised[0]).toContain('ask_user');
  });

  it('does NOT advertise it into an EMPTY catalog — "zero tools" must stay a fault signal', async () => {
    const advertised: Array<string[] | undefined> = [];
    const rec = recorder();
    await startRun(4405, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: [],
      runTool: async () => ({ ok: true }),
      stream: async (opts) => {
        advertised.push(opts.tools?.map((t) => t.function.name));
        return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      },
      persistence: rec.persistence,
      userTurn: 'have a look',
    });
    // A failed tenant tool load is told apart from a model that declined to act by
    // exactly this number; one injected tool would report it as a working catalog.
    expect(advertised[0] ?? []).toHaveLength(0);
  });

  it('does NOT advertise it on a surface with no tool runner — an unrunnable tool is a trap', async () => {
    const advertised: Array<string[] | undefined> = [];
    const rec = recorder();
    await startRun(4402, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      stream: async (opts) => {
        advertised.push(opts.tools?.map((t) => t.function.name));
        return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      },
      persistence: rec.persistence,
      userTurn: 'have a look',
    });
    expect(advertised[0] ?? []).not.toContain('ask_user');
  });

  it('settles the run on the question, carrying the block the transcript renders as a card', async () => {
    const rec = recorder();
    let turns = 0;
    await startRun(4403, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => {
        throw new Error('ask_user must never reach the host tool runner');
      },
      stream: async () => {
        turns += 1;
        return {
          text: 'Two ways to go.',
          toolCalls: [{
            id: 'q1',
            name: 'ask_user',
            args: JSON.stringify({ question: 'Close them or roadmap them?', options: [{ label: 'Close' }, { label: 'Roadmap' }] }),
          }],
          finishReason: 'tool_calls',
        };
      },
      persistence: rec.persistence,
      userTurn: 'these tickets are stale',
    });
    // ONE turn: the question ends the run rather than looping for a tool result.
    expect(turns).toBe(1);
    // ONE reply, carrying the lead-in prose AND the canonical block.
    expect(rec.sent).toHaveLength(1);
    expect(rec.sent[0]).toContain('Two ways to go.');
    expect(parseAskUser(rec.sent[0])?.question).toBe('Close them or roadmap them?');
    // …and it is the message the "Answer needed" banner blocks the composer on.
    expect(selectPendingAskUser([{ id: 1, role: 'assistant', content: rec.sent[0] }])).not.toBeNull();
  });

  it('tells the model how to retry a malformed question instead of swallowing it', async () => {
    const rec = recorder();
    const toolResults: string[] = [];
    let turn = 0;
    await startRun(4404, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => ({ ok: true }),
      stream: async (opts) => {
        for (const m of opts.messages) if (m.role === 'tool') toolResults.push(String(m.content));
        turn += 1;
        // First turn: a bare call with one option and no prose — not a card, and
        // nothing to fall back on.
        if (turn === 1) {
          return {
            text: '',
            toolCalls: [{ id: 'q1', name: 'ask_user', args: JSON.stringify({ question: 'Which?', options: ['only one'] }) }],
            finishReason: 'tool_calls',
          };
        }
        return { text: 'Closing them, then.', toolCalls: [], finishReason: 'stop' };
      },
      persistence: rec.persistence,
      userTurn: 'these tickets are stale',
    });
    expect(toolResults.join('\n')).toContain('ask_user needs');
    expect(rec.sent.at(-1)).toBe('Closing them, then.');
  });

  // Chat #133: "complete the remaining tickets using subagents" — the run held
  // spawn_agents and asked "execution is disabled… no developer agents" instead.
  describe('an explicit sub-agent request is started, not asked about', () => {
    const SPAWN_TOOLS = ['read_file', 'spawn_agent', 'spawn_agents'].map((name) => ({
      type: 'function' as const,
      function: { name, description: name, parameters: {} },
    }));
    const SPAWN = { id: 's1', name: 'spawn_agents', args: JSON.stringify({ workstreams: [{ label: 'S2', task: 'do S2', ticket: '2861', role: 'code' }] }) };

    it('answers the question with the delegation contract, and the next turn spawns', async () => {
      const rec = recorder();
      const toolResults: string[] = [];
      const ran: string[] = [];
      let turn = 0;
      await startRun(4406, {
    entryPoint: 'vscode',
        resolvedSystemPrompt: 'sys',
        tools: SPAWN_TOOLS,
        runTool: async (name) => { ran.push(name); return { ok: true }; },
        stream: async (opts) => {
          for (const m of opts.messages) if (m.role === 'tool') toolResults.push(String(m.content));
          turn += 1;
          if (turn === 1) {
            return {
              text: '',
              toolCalls: [{ id: 'q1', name: 'ask_user', args: JSON.stringify({ question: 'Execution is disabled. How would you like to proceed?', options: [{ label: 'Dispatch to cloud' }, { label: 'Wait' }] }) }],
              finishReason: 'tool_calls',
            };
          }
          if (turn === 2) return { text: '', toolCalls: [SPAWN], finishReason: 'tool_calls' };
          return { text: 'S2 delivered by a sub-agent.', toolCalls: [], finishReason: 'stop' };
        },
        persistence: rec.persistence,
        userTurn: 'complete the remaining tickets using subagents',
      });
      expect(getRunTrace(4406).some((e) => e.label === 'loop.recover_undelegated_request')).toBe(true);
      expect(toolResults.join('\n')).toContain('SUB-AGENTS');
      expect(ran).toContain('spawn_agents');
      // The question was never settled as the reply — no card for the user to answer.
      expect(rec.sent.some((m) => parseAskUser(m) !== null)).toBe(false);
    });

    it('re-prompts a prose ending once, and the next turn spawns', async () => {
      const rec = recorder();
      const ran: string[] = [];
      let turn = 0;
      await startRun(4407, {
    entryPoint: 'vscode',
        resolvedSystemPrompt: 'sys',
        tools: SPAWN_TOOLS,
        runTool: async (name) => { ran.push(name); return { ok: true }; },
        stream: async () => {
          turn += 1;
          if (turn === 1) return { text: 'Agent execution is disabled in this workspace and there are no developer agents.', toolCalls: [], finishReason: 'stop' };
          if (turn === 2) return { text: '', toolCalls: [SPAWN], finishReason: 'tool_calls' };
          return { text: 'S2 delivered by a sub-agent.', toolCalls: [], finishReason: 'stop' };
        },
        persistence: rec.persistence,
        userTurn: 'complete the remaining tickets using subagents',
      });
      expect(getRunTrace(4407).some((e) => e.label === 'loop.recover_undelegated_request')).toBe(true);
      expect(ran).toContain('spawn_agents');
    });

    it('still settles on the question when the user did not ask for sub-agents', async () => {
      const rec = recorder();
      await startRun(4408, {
    entryPoint: 'vscode',
        resolvedSystemPrompt: 'sys',
        tools: SPAWN_TOOLS,
        runTool: async () => ({ ok: true }),
        stream: async () => ({
          text: '',
          toolCalls: [{ id: 'q1', name: 'ask_user', args: JSON.stringify({ question: 'Which slice first?', options: [{ label: 'S2' }, { label: 'S3' }] }) }],
          finishReason: 'tool_calls',
        }),
        persistence: rec.persistence,
        userTurn: 'complete the remaining tickets',
      });
      expect(getRunTrace(4408).some((e) => e.label === 'loop.recover_undelegated_request')).toBe(false);
      expect(parseAskUser(rec.sent[0] ?? '')?.question).toBe('Which slice first?');
    });
  });

  // Auto mode: the host's `answerQuestion` resolver (the tool gate's auto-approve ref)
  // answers a WELL-FORMED question so the run continues instead of stalling on the card.
  describe('auto-mode answerQuestion — a resolvable question continues the run', () => {
    const QUESTION = { question: 'Which first?', options: [{ label: 'S2', recommended: true }, { label: 'S3' }] };

    it('answers the resolved option and continues; the question never settles as a card', async () => {
      const rec = recorder();
      const toolResults: string[] = [];
      let turn = 0;
      const resolved: string[] = [];
      await startRun(4409, {
    entryPoint: 'vscode',
        resolvedSystemPrompt: 'sys',
        tools: READ_TOOL,
        runTool: async () => ({ ok: true }),
        answerQuestion: (q) => {
          resolved.push(q.question);
          return q.options.find((o) => o.recommended)?.label ?? q.options[0]?.label ?? null;
        },
        stream: async (opts) => {
          for (const m of opts.messages) if (m.role === 'tool') toolResults.push(String(m.content));
          turn += 1;
          if (turn === 1) {
            return {
              text: 'Two ways to go.',
              toolCalls: [{ id: 'q1', name: 'ask_user', args: JSON.stringify(QUESTION) }],
              finishReason: 'tool_calls',
            };
          }
          return { text: 'Doing S2.', toolCalls: [], finishReason: 'stop' };
        },
        persistence: rec.persistence,
        userTurn: 'these tickets are stale',
      });
      // The resolver saw the question, the run went PAST it, and the answer was the tool result.
      expect(resolved).toEqual(['Which first?']);
      expect(turn).toBe(2);
      expect(toolResults.join('\n')).toContain('S2');
      // The question was never settled as a reply/card.
      expect(rec.sent.some((m) => parseAskUser(m) !== null)).toBe(false);
      expect(selectPendingAskUser([{ id: 1, role: 'assistant', content: rec.sent[0] ?? '' }])).toBeNull();
      expect(rec.sent.at(-1)).toBe('Doing S2.');
      expect(getRunTrace(4409).some((e) => e.label === 'loop.auto_answer_ask_user')).toBe(true);
    });

    it('still settles on the card when the resolver returns null (Auto off)', async () => {
      const rec = recorder();
      let turn = 0;
      await startRun(4410, {
    entryPoint: 'vscode',
        resolvedSystemPrompt: 'sys',
        tools: READ_TOOL,
        runTool: async () => ({ ok: true }),
        answerQuestion: () => null,
        stream: async () => {
          turn += 1;
          return {
            text: 'Two ways to go.',
            toolCalls: [{ id: 'q1', name: 'ask_user', args: JSON.stringify(QUESTION) }],
            finishReason: 'tool_calls',
          };
        },
        persistence: rec.persistence,
        userTurn: 'these tickets are stale',
      });
      // ONE turn: the null resolver lets the question settle as today.
      expect(turn).toBe(1);
      expect(parseAskUser(rec.sent[0] ?? '')?.question).toBe('Which first?');
      expect(selectPendingAskUser([{ id: 1, role: 'assistant', content: rec.sent[0] ?? '' }])).not.toBeNull();
    });
  });
});

describe('the reasoning channel a run persists', () => {
  const recorder = () => {
    const sent: string[] = [];
    return {
      sent,
      persistence: {
        sendMessages: async (_chatId: number, msgs: Array<{ role: string; content: string }>) => {
          for (const m of msgs) if (m.role === 'assistant') sent.push(m.content);
          return [];
        },
      },
    };
  };

  const answers = (text: string): { stream: BrainStreamFn } => ({
    stream: async () => ({ text, toolCalls: [], finishReason: 'stop' }),
  });

  it('CLOSES a block the model left open, so no later reader depends on the model closing it', async () => {
    // The reported failure at the storage layer: the whole reply — a question the run
    // was blocked on — inside a `<think>` that never closed. Stored raw, every reader
    // that recognises reasoning by its closing tag saw the scratchpad as the message.
    const rec = recorder();
    await startRun(4501, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      ...answers('<think>Both are archived. Close them or roadmap them?'),
      persistence: rec.persistence,
      userTurn: 'these tickets are stale',
    });
    expect(rec.sent).toEqual(['<think>Both are archived. Close them or roadmap them?</think>']);
    // Reasoning-only stays reasoning-only — the transcript decides what to show, because
    // only it knows whether the run is over (see `strandedReplyKey`).
    expect(answerTextOf(rec.sent[0]!)).toBe('');
    expect(thoughtTextOf(rec.sent[0]!)).toBe('Both are archived. Close them or roadmap them?');
  });

  it('separates reasoning from the answer into one canonical block', async () => {
    const rec = recorder();
    await startRun(4502, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      ...answers('First.<thinking>weighing it up</thinking>Then the answer.'),
      persistence: rec.persistence,
      userTurn: 'go',
    });
    expect(rec.sent[0]).toBe(['<think>weighing it up</think>', '', 'First.', '', 'Then the answer.'].join('\n'));
  });

  it('leaves a plain reply exactly as written', async () => {
    const rec = recorder();
    await startRun(4503, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      ...answers('Patched the scroll lock.'),
      persistence: rec.persistence,
      userTurn: 'fix it',
    });
    expect(rec.sent).toEqual(['Patched the scroll lock.']);
  });

  it('does not touch a reasoning tag inside a code fence — the reply is ABOUT the tag', async () => {
    const text = ['Strip it like this:', '', '```', '<think>hidden</think>', '```', '', 'That is all.'].join('\n');
    const rec = recorder();
    await startRun(4504, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      ...answers(text),
      persistence: rec.persistence,
      userTurn: 'how do I strip reasoning',
    });
    expect(rec.sent).toEqual([text]);
  });
});

describe('mid-turn text is marked, so the Evermind learn gate never trains on it', () => {
  type Sent = { role: string; content: string; metadata?: string };
  const READ_TOOL = [{ type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } }];

  it('tags the block a turn says before its tool calls, and leaves the final answer untagged', async () => {
    const sent: Sent[] = [];
    const persistence = {
      sendMessages: async (chatId: number, msgs: Sent[]) => {
        sent.push(...msgs);
        return msgs.map((m, i) => ({ id: 3000 + sent.length + i, chatId, createdAt: '', ...m }));
      },
    } as never;
    let turn = 0;
    const served = { resolvedModel: 'direct/minimax/MiniMax-M2.7', account: 'own' };
    const stream: BrainStreamFn = async () => {
      turn += 1;
      if (turn === 1) {
        return { text: 'Let me check whether the hook is already imported.', toolCalls: [{ id: 'c1', name: 'read_file', args: JSON.stringify({ path: 'a.ts' }) }], finishReason: 'tool_calls', ...served };
      }
      return { text: 'The hook was not imported; the import is now added and the file compiles.', toolCalls: [], finishReason: 'stop', ...served };
    };
    await startRun(4300, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: READ_TOOL,
      runTool: async () => ({ ok: true, content: 'body' }),
      stream,
      persistence,
      userTurn: 'add the import',
    });

    const assistant = sent.filter((m) => m.role === 'assistant');
    const midTurn = assistant.find((m) => m.content.includes('Let me check'));
    const answer = assistant.find((m) => m.content.includes('import is now added'));
    expect(midTurn && isMidTurnMetadata(midTurn.metadata)).toBe(true);
    // The tag rides WITH the provenance, not instead of it.
    expect(parseMessageProvenance(midTurn!)).toEqual({ model: 'direct/minimax/MiniMax-M2.7', account: 'own' });
    expect(answer && isMidTurnMetadata(answer.metadata)).toBe(false);
  });
});

describe('planning ends in tasks, and the tasks are the hand-off (chat #133)', () => {
  type Sent = { role: string; content: string; metadata?: string };
  const spec = (name: string) => ({ type: 'function' as const, function: { name, description: name, parameters: {} } });
  const PLAN = {
    summary: 'StatTile moves to adminShared; the drawer moves to SlideOutPanel.',
    tasks: [
      { title: 'One StatTile', brief: 'Move StatTile into adminShared.tsx.', paths: ['frontend/src/components/admin/adminShared.tsx'] },
      { title: 'Drawer on SlideOutPanel', brief: 'Rebuild UserDetailDrawer on SlideOutPanel.', paths: ['frontend/src/components/UserDetailDrawer.tsx'] },
    ],
  };
  const persistenceInto = (sent: Sent[]) => ({
    sendMessages: async (chatId: number, msgs: Sent[]) => {
      sent.push(...msgs);
      return msgs.map((m, i) => ({ id: 7000 + sent.length + i, chatId, seq: 0, createdAt: '', ...m }));
    },
  }) as never;

  it('files a ticket per task, fans the tasks out to parallel coders, and codes from then on', async () => {
    const sent: Sent[] = [];
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const roles: string[] = [];
    const advertised: string[][] = [];
    let nextId = 900;
    let turn = 0;
    await startRun(5301, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: [spec('read_file'), spec('edit_file'), spec('builtin_tasks_create'), spec('builtin_chats_link_ticket'), spec('spawn_agents')],
      projectId: 11,
      runTool: async (name, args) => {
        calls.push({ name, args: args as Record<string, unknown> });
        if (name === 'builtin_tasks_create') return { id: (nextId += 1), title: (args as { title: string }).title };
        if (name === 'spawn_agents') return { ok: true, workstreams: [{ ok: true, label: 'a' }, { ok: true, label: 'b' }], changedFiles: ['frontend/src/components/UserDetailDrawer.tsx'] };
        return { ok: true };
      },
      stream: async (opts) => {
        turn += 1;
        roles.push(String(opts.role));
        advertised.push((opts.tools ?? []).map((t) => t.function.name));
        if (turn === 1) return { text: 'The analysis is done.', toolCalls: [{ id: 'h1', name: 'hand_off', args: JSON.stringify(PLAN) }], finishReason: 'tool_calls' };
        return { text: 'Verified, committed and pushed.', toolCalls: [], finishReason: 'stop' };
      },
      persistence: persistenceInto(sent),
      userTurn: 'finish S0',
    });

    // One ticket per task, each linked to the chat — by its own create call now (the run
    // stamps its chat, the server links; see runStore/createChatStamp.test.ts), so no
    // separate link step follows.
    expect(calls.filter((c) => c.name === 'builtin_tasks_create').map((c) => c.args.title)).toEqual(['One StatTile', 'Drawer on SlideOutPanel']);
    expect(calls.filter((c) => c.name === 'builtin_chats_link_ticket')).toHaveLength(0);
    // The tasks ran side by side, on the coding role, each on its ticket — as clones, no read-only flag.
    const fan = calls.find((c) => c.name === 'spawn_agents');
    const workstreams = fan?.args.workstreams as Array<{ role: string; ticket: string; task: string }>;
    expect(fan?.args.read_only).toBeUndefined();
    expect(workstreams.map((w) => [w.role, w.ticket])).toEqual([['code', '901'], ['code', '902']]);
    expect(workstreams[0]!.task).toContain('do not redo it');
    // The plan is in the chat, naming the tickets.
    expect(sent.some((m) => m.content.includes('Plan — 2 tasks') && m.content.includes('#901') && m.content.includes('#902'))).toBe(true);
    // Planning offered hand_off; the coder that followed was not offered it again.
    expect(roles).toEqual(['plan', 'code']);
    expect(advertised[0]).toContain('hand_off');
    expect(advertised[1]).not.toContain('hand_off');
    expect(getRunTrace(5301).some((e) => e.label === 'llm.role_handoff')).toBe(true);
  });

  it('hands overlapping tasks to the coder in order instead of fanning them out', async () => {
    const calls: string[] = [];
    let handOffResult = '';
    let turn = 0;
    const overlapping = { summary: 's', tasks: [
      { title: 'A', brief: 'a', paths: ['src/x'] },
      { title: 'B', brief: 'b', paths: ['src/x/y.ts'] },
    ] };
    await startRun(5302, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      tools: [spec('read_file'), spec('spawn_agents')],
      runTool: async (name) => { calls.push(name); return { ok: true }; },
      stream: async (opts) => {
        turn += 1;
        // The first overlapping plan is sent back once naming the clash; the planner hands it off again unchanged.
        if (turn <= 2) return { text: '', toolCalls: [{ id: `h${turn}`, name: 'hand_off', args: JSON.stringify(overlapping) }], finishReason: 'tool_calls' };
        const tool = opts.messages.filter((m) => m.role === 'tool').at(-1);
        handOffResult = String(tool?.content ?? '');
        return { text: 'Done.', toolCalls: [], finishReason: 'stop' };
      },
      persistence: persistenceInto([]),
      userTurn: 'do it',
    });
    expect(calls).not.toContain('spawn_agents');
    expect(handOffResult).toContain('"mode":"inline"');
    expect(handOffResult).toContain('Implement the tasks below in order');
  });
});

describe('a run can be steered while it runs, and a sub-agent is just a run with an owner', () => {
  type Sent = { role: string; content: string; metadata?: string };
  const READ_TOOL = [{ type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } }];
  const recording = (sent: Array<Sent & { chatId: number }>) =>
    ({
      sendMessages: async (chatId: number, msgs: Sent[]) => {
        sent.push(...msgs.map((m) => ({ ...m, chatId })));
        return msgs.map((m, i) => ({ id: 5000 + sent.length + i, chatId, createdAt: '', ...m }));
      },
    }) as never;

  it('puts direction queued mid-run in front of the NEXT turn, not after the run', async () => {
    const seen: string[][] = [];
    let turn = 0;
    const stream: BrainStreamFn = async (opts) => {
      turn += 1;
      seen.push((opts.messages as Array<{ role: string; content: unknown }>).filter((m) => m.role === 'user').map((m) => String(m.content)));
      if (turn === 1) {
        queueRunSteering(4400, 'only the API half');
        return { text: '', toolCalls: [{ id: 'c1', name: 'read_file', args: JSON.stringify({ path: 'a.ts' }) }], finishReason: 'tool_calls' };
      }
      return { text: 'Done with the API half.', toolCalls: [], finishReason: 'stop' };
    };
    await startRun(4400, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', tools: READ_TOOL, runTool: async () => ({ ok: true }), stream, persistence: recording([]), userTurn: 'port it' });
    expect(seen[1]).toContain('only the API half');
  });

  it('re-opens a run that was about to end when direction arrives with its last turn', async () => {
    let turn = 0;
    const stream: BrainStreamFn = async () => {
      turn += 1;
      if (turn === 1) {
        queueRunSteering(4401, 'also cover the edge case');
        return { text: 'All done.', toolCalls: [], finishReason: 'stop' };
      }
      return { text: 'Edge case covered too.', toolCalls: [], finishReason: 'stop' };
    };
    await startRun(4401, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', tools: READ_TOOL, runTool: async () => ({ ok: true }), stream, persistence: recording([]), userTurn: 'do it' });
    expect(turn).toBe(2);
  });

  it('runs a child on its own key while everything it says lands in the owner chat, as the child', async () => {
    const sent: Array<Sent & { chatId: number }> = [];
    // The owner has run in this chat, so its live view exists to be spliced into.
    await startRun(77, { entryPoint: 'vscode', resolvedSystemPrompt: 'sys', stream: async () => ({ text: 'Delegating.', toolCalls: [], finishReason: 'stop' }), persistence: recording([]), userTurn: 'find it' });
    const stream: BrainStreamFn = async () => ({ text: 'Found it in src/auth.ts:12.', toolCalls: [], finishReason: 'stop' });
    await startRun(-9001, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      stream,
      persistence: recording(sent),
      userTurn: 'where is the auth middleware?',
      lineage: { rootChatId: 77, ownerKey: 77, ownerName: 'BuilderForce', handle: 'a1', label: 'locate auth', agent: { ref: 'agent_ada', name: 'Ada' }, depth: 1 },
    });
    const reply = sent.find((m) => m.role === 'assistant');
    expect(reply?.chatId).toBe(77);
    expect(parseSubagentOrigin(reply!)).toEqual({ handle: 'a1', owner: 'BuilderForce', label: 'locate auth' });
    // Its own cell holds its answer — the owner reads its report from there.
    expect(getRunSnapshot(-9001).appended.some((m) => m.content.includes('src/auth.ts'))).toBe(true);
    // …and the owner's live view got it too.
    expect(getRunSnapshot(77).appended.some((m) => m.content.includes('src/auth.ts'))).toBe(true);
  });
});

describe('a run has ONE durable store for its steps', () => {
  type Sent = { role: string; content: string; metadata?: string };

  it('persists every trace event the run records — dedupe stubs included — as one step row each, batched', async () => {
    const requests: Sent[][] = [];
    const persistence = {
      sendMessages: async (chatId: number, msgs: Sent[]) => {
        requests.push(msgs);
        return msgs.map((m, i) => ({ id: 2000 + requests.length * 100 + i, chatId, createdAt: '', ...m }));
      },
    } as never;
    // The same read twice (the second is answered by the read-dedupe stub, which used
    // to reach only the run-end trace copy), then an answer.
    let turn = 0;
    const stream: BrainStreamFn = async () => {
      turn += 1;
      if (turn <= 2) return { text: '', toolCalls: [{ id: `c${turn}`, name: 'read_file', args: JSON.stringify({ path: 'a.ts' }) }], finishReason: 'tool_calls' };
      return { text: 'a.ts renders the bubble.', toolCalls: [], finishReason: 'stop' };
    };
    await startRun(4300, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      stream,
      persistence,
      tools: [{ type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } }],
      runTool: async () => ({ ok: true, content: 'export const a = 1;' }),
      userTurn: 'what does a.ts do?',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const sig = (category: string | undefined, label: string | undefined, ts: string | undefined) => `${category}|${label}|${ts}`;
    const stepSigs = requests.flat()
      .filter((m) => m.role === 'tool')
      .map((m) => {
        const meta = JSON.parse(m.metadata ?? '{}') as { category?: string; label?: string; ts?: string };
        return sig(meta.category, meta.label, meta.ts);
      });
    const traceSigs = getRunTrace(4300).map((e) => sig(e.category, e.label, e.ts));
    expect(traceSigs.length).toBeGreaterThan(0);
    expect(stepSigs.sort()).toEqual(traceSigs.sort());
    // Batched: the steps did not each cost a request.
    expect(requests.length).toBeLessThan(stepSigs.length);
  });
});

describe('the window fit and HTTP-status failures, wired through the run', () => {
  const persistence = { sendMessages: async () => [] };

  it('packs the transcript for a cloud model the gateway catalog says is small', async () => {
    const sentLengths: number[] = [];
    const small = 'direct/cloudflare/@cf/meta/llama-3.3-70b';
    await startRun(5401, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      model: small,
      modelStrict: true,
      maxTokens: 512,
      windowSources: { cloud: gatewayModelWindows({ byo: { models: [{ id: small, contextWindow: 4_096 }] } }) },
      seed: windowFitTranscript().slice(1, -1),
      userTurn: 'Now wire the chip row.',
      stream: async (opts) => {
        sentLengths.push(opts.messages.length);
        return { text: 'Wired.', toolCalls: [], finishReason: 'stop', resolvedModel: small };
      },
      persistence,
    });
    const fit = getRunTrace(5401).find((e) => e.label === 'llm.handoff');
    expect(fit?.args).toMatchObject({ to: small });
    expect((fit?.args as { dropped: number }).dropped).toBeGreaterThan(0);
    // The request carried fewer messages than the transcript holds.
    expect(sentLengths[0]).toBeLessThan(windowFitTranscript().length);
  });

  it('retries a turn the gateway answered 429 instead of ending the run', async () => {
    let calls = 0;
    await startRun(5402, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      stream: async () => {
        calls += 1;
        if (calls === 1) throw brainRequestError(429, { error: 'rate limited' });
        return { text: 'Here is the answer.', toolCalls: [], finishReason: 'stop' };
      },
      persistence,
      userTurn: 'explain a.ts',
    });
    expect(calls).toBe(2);
    expect(getRunTrace(5402).some((e) => e.label === 'llm.transport_error')).toBe(true);
    expect(getRunSnapshot(5402).error).toBe('');
  });

  it('still surfaces a refused request (402) as the run error, with its action', async () => {
    let calls = 0;
    await startRun(5403, {
    entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      stream: async () => {
        calls += 1;
        throw brainRequestError(402, { error: 'needs a validated card', code: 'card_required' });
      },
      persistence,
      userTurn: 'explain a.ts',
    });
    expect(calls).toBe(1);
    expect(getRunSnapshot(5403).error).toBe('needs a validated card');
  });
});
