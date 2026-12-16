/**
 * PRD 51 "Done when": the VS Code / web Brain and the Canvas Brain call the SAME `startRun`, so ONE scripted model + tool sequence (a tool
 * call, a turn cut off by the output ceiling that is retried, then a final answer) leaves the same record on both:
 *
 *   - the same live-activity phase sequence (what the in-flight row showed),
 *   - the same trace categories, with exactly ONE `run.retry` step (reason `truncated`),
 *   - the same settle outcome kind (the uniform outcome row and the `afterSettle` port),
 *   - the same diagnostics verdict (`gatherChatDiagnostics` + `buildChatDiagnosticsReport`, the report `brainTriage` feeds).
 *
 * The canvas-shaped request mirrors `frontend/src/lib/canvasBrainRequest.ts` field for field - `entryPoint: 'canvas'`, a string run key,
 * `serverChatId: null`, the surface's tool specs and `runTool`, `deliveryRungs`, `afterSettle`, the session timeline as `persistence` -
 * with its ports stubbed. It is rebuilt here, not imported, because the frontend is a different package; the frontend half of the same
 * claim (the canvas builds exactly this request) is `frontend/src/lib/canvasBrainRequest.conformance.test.ts`; both assert the ONE
 * invariant list `canvasRequestViolations`.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { resetRunSteering, type RunOutcomeRow } from '@builderforce/agent-run';
import type { BrainMessage } from './types';
import type { StreamChatResult } from './streamChatCompletion';
import { gatherChatDiagnostics } from './gatherChatDiagnostics';
import { buildChatDiagnosticsReport } from './chatDiagnosticsReport';
import { getRunSnapshot, getRunTrace, resetBrainRunStore, subscribeRun } from './runStore/runControl';
import { startRun } from './runStore/startRun';
import { canvasRequestViolations } from './run/canvasRequestConformance';
import type { BrainRunRequest, BrainRunSettled, BrainStreamFn, RunKey } from './runStore/runTypes';
import type { BrainTraceEvent } from './brainTriage';

beforeEach(() => {
  resetBrainRunStore();
  resetRunSteering();
});

const TOOL = 'surface_add_object';
const ANSWER = 'Added the object and finished.';

const toolSpec = { type: 'function' as const, function: { name: TOOL, description: 'Add an object.', parameters: { type: 'object' as const, properties: {} } } };

/** The ONE scripted model: a tool call, a truncated completion (retried), then the final answer. */
const SCRIPT: StreamChatResult[] = [
  { text: '', toolCalls: [{ id: 'call_1', name: TOOL, args: '{}' }], finishReason: 'tool_calls', resolvedModel: 'model-a', usage: { prompt: 10, completion: 4 } },
  { text: 'Half of an ans', toolCalls: [], finishReason: 'length', resolvedModel: 'model-a', usage: { prompt: 20, completion: 8 } },
  { text: ANSWER, toolCalls: [], finishReason: 'stop', resolvedModel: 'model-a', usage: { prompt: 24, completion: 6 } },
];

interface Seen {
  phases: string[];
  trace: BrainTraceEvent[];
  rows: RunOutcomeRow[];
  settled: BrainRunSettled[];
  toolCalls: string[];
  persisted: Array<{ role: string; content: string }>;
  modelCalls: number;
  verdict: string | null;
}

/** Build the request's shared ports: the scripted stream, the surface's tool port and an in-memory persistence port. */
function ports() {
  const seen = { modelCalls: 0, toolCalls: [] as string[], persisted: [] as Array<{ role: string; content: string }>, rows: [] as RunOutcomeRow[], settled: [] as BrainRunSettled[] };
  let id = 0;
  const stream: BrainStreamFn = async () => {
    const turn = SCRIPT[seen.modelCalls] ?? SCRIPT[SCRIPT.length - 1]!;
    seen.modelCalls += 1;
    return turn;
  };
  const persistence: BrainRunRequest['persistence'] = {
    sendMessages: async (chatId, batch) => batch.map((row) => {
      seen.persisted.push({ role: row.role, content: row.content });
      id += 1;
      return { id, chatId, createdAt: '', metadata: row.metadata ?? null, seq: id, ...row } as unknown as BrainMessage;
    }),
  };
  const runTool: NonNullable<BrainRunRequest['runTool']> = async (name) => { seen.toolCalls.push(name); return { ok: true }; };
  return { seen, stream, persistence, runTool };
}

/** The VSIX / web-shaped request: a numeric chat key, the surface's own entry label, no surface rungs and no `afterSettle`. */
function vsixRequest(p: ReturnType<typeof ports>): BrainRunRequest {
  return {
    entryPoint: 'vscode',
    resolvedSystemPrompt: 'You are the Brain.',
    stream: p.stream,
    persistence: p.persistence,
    userTurn: 'add an object',
    tools: [toolSpec],
    runTool: p.runTool,
    reportRunRecord: async (row) => { p.seen.rows.push(row as RunOutcomeRow); },
  };
}

/** The canvas-shaped request, built the way `buildCanvasBrainRequest` builds it (its ports stubbed). */
function canvasRequest(p: ReturnType<typeof ports>): BrainRunRequest {
  return {
    entryPoint: 'canvas',
    reportRunRecord: async (row) => { p.seen.rows.push(row as RunOutcomeRow); },
    resolvedSystemPrompt: 'You are the canvas Brain.\n\nBoard snapshot: (empty)',
    stream: p.stream,
    persistence: p.persistence,
    // A canvas session has no server chat of its own.
    serverChatId: null,
    userTurn: 'add an object',
    seed: [],
    tools: [toolSpec],
    runTool: p.runTool,
    needsConfirm: () => false,
    // The surface rungs are DATA walked by the shared ladder; none applies to this turn.
    deliveryRungs: { rungs: () => [], sticky: [] },
    afterSettle: (settled) => { p.seen.settled.push(settled); },
    // No `pickFallbackModel`: the web chat omits it for policy `none`, and this mirror is built under `none`.
    chatMode: 'chat',
  };
}

/** Run the scripted sequence through the shared `startRun` and read what each observer saw. */
async function drive(key: RunKey, build: (p: ReturnType<typeof ports>) => BrainRunRequest): Promise<Seen> {
  const p = ports();
  const phases: string[] = [];
  const unsubscribe = subscribeRun(key, () => {
    const phase = getRunSnapshot(key).activity?.phase;
    if (phase && phases.at(-1) !== phase) phases.push(phase);
  });
  const outcome = await startRun(key, build(p));
  unsubscribe();
  expect(outcome).toBe('ran');
  const trace = getRunTrace(key);
  const diagnostics = await gatherChatDiagnostics({ surface: 'conformance', trace });
  const report = buildChatDiagnosticsReport({ diagnostics, events: trace, messages: [], surface: 'conformance', now: () => new Date(0) });
  return { phases, trace, rows: p.seen.rows, settled: p.seen.settled, toolCalls: p.seen.toolCalls, persisted: p.seen.persisted, modelCalls: p.seen.modelCalls, verdict: report.likelyCause };
}

const categories = (trace: readonly BrainTraceEvent[]): string[] => trace.map((e) => e.category);

async function both(): Promise<{ vsix: Seen; canvas: Seen }> {
  const vsix = await drive(7101, vsixRequest);
  resetBrainRunStore();
  resetRunSteering();
  const canvas = await drive('canvas:session-1', canvasRequest);
  return { vsix, canvas };
}

describe('the canvas-shaped request', () => {
  it('regression: the mirrored canvas request holds the shared invariant list (the same one the real builder is held to)', () => {
    expect(canvasRequestViolations(canvasRequest(ports()))).toEqual([]);
  });

  it('regression: policy none with no pickFallbackModel is conformant (the web chat omits the selector too)', () => {
    const none = { mode: 'none' as const, candidates: [], notify: false };
    expect(canvasRequestViolations(canvasRequest(ports()), undefined, { policy: none })).toEqual([]);
  });

  it('regression: a strict internal pin with no pickFallbackModel is conformant; a non-strict internal one is a violation', () => {
    const internal = { mode: 'internal' as const, candidates: [], notify: false };
    expect(canvasRequestViolations(canvasRequest(ports()), undefined, { policy: internal, strict: true })).toEqual([]);
    expect(canvasRequestViolations(canvasRequest(ports()), undefined, { policy: internal })).toEqual([expect.stringContaining('pickFallbackModel')]);
  });

  it('regression: auto-select with no pickFallbackModel is a violation (its hand-off rungs could never hand off)', () => {
    const auto = { mode: 'auto-select' as const, candidates: ['a/x', 'b/y'], notify: true };
    expect(canvasRequestViolations(canvasRequest(ports()), undefined, { policy: auto })).toEqual([expect.stringContaining('pickFallbackModel')]);
    const withSelector = { ...canvasRequest(ports()), pickFallbackModel: () => 'b/y' };
    expect(canvasRequestViolations(withSelector, undefined, { policy: auto })).toEqual([]);
  });

  it('regression: a selector under policy none or a strict pin is a violation (a silent failover)', () => {
    const none = { mode: 'none' as const, candidates: [], notify: false };
    const internal = { mode: 'internal' as const, candidates: [], notify: false };
    const withSelector = { ...canvasRequest(ports()), pickFallbackModel: () => 'b/y' };
    expect(canvasRequestViolations(withSelector, undefined, { policy: none })).toEqual([expect.stringContaining('silent failover')]);
    expect(canvasRequestViolations(withSelector, undefined, { policy: internal, strict: true })).toEqual([expect.stringContaining('silent failover')]);
  });

  it('regression: without policy facts the selector is not asserted', () => {
    expect(canvasRequestViolations(canvasRequest(ports()))).toEqual([]);
  });

  it('regression: the invariant list catches a request that is not canvas-shaped', () => {
    const request = { ...canvasRequest(ports()), entryPoint: 'web' as const, serverChatId: 9, maxRunBudgetUsd: 5 };
    expect(canvasRequestViolations(request)).toEqual(expect.arrayContaining([
      expect.stringContaining('entryPoint'),
      expect.stringContaining('serverChatId'),
      expect.stringContaining('maxRunBudgetUsd'),
    ]));
  });
});

describe('one scripted task through the shared startRun: VSIX/web request vs canvas request', () => {
  it('both surfaces run the same sequence: one tool call, one retried truncation, the final answer', async () => {
    const { vsix, canvas } = await both();
    for (const seen of [vsix, canvas]) {
      expect(seen.toolCalls).toEqual([TOOL]);
      expect(seen.modelCalls).toBe(3);
      expect(seen.persisted.filter((m) => m.role === 'assistant').at(-1)?.content).toBe(ANSWER);
    }
  });

  it('regression: the live-activity phase sequence is identical on both surfaces', async () => {
    const { vsix, canvas } = await both();
    expect(vsix.phases.length).toBeGreaterThan(0);
    expect(canvas.phases).toEqual(vsix.phases);
  });

  it('regression: the trace categories are identical, and each surface leaves exactly ONE run.retry step (reason truncated)', async () => {
    const { vsix, canvas } = await both();
    expect(categories(canvas.trace)).toEqual(categories(vsix.trace));
    for (const seen of [vsix, canvas]) {
      const retries = seen.trace.filter((e) => e.label === 'run.retry');
      expect(retries).toHaveLength(1);
      expect(retries[0]).toMatchObject({ category: 'message', result: { reason: 'truncated', finishReason: 'length', model: 'model-a' } });
    }
  });

  it('regression: the settle outcome kind is identical - the uniform outcome row finished on both, and the canvas afterSettle port is told the same', async () => {
    const { vsix, canvas } = await both();
    expect(vsix.rows).toHaveLength(1);
    expect(canvas.rows).toHaveLength(1);
    expect(canvas.rows[0]!.terminalStatus).toBe(vsix.rows[0]!.terminalStatus);
    expect(vsix.rows[0]).toMatchObject({ entryPoint: 'vscode', terminalStatus: 'completed' });
    expect(canvas.rows[0]).toMatchObject({ entryPoint: 'canvas', terminalStatus: 'completed' });
    expect(canvas.settled).toEqual([{ kind: 'finished', answer: ANSWER, aborted: false }]);
  });

  it('regression: the diagnostics verdict (gatherChatDiagnostics + the triage report) is identical, and a retried truncation does not read as a failure', async () => {
    const { vsix, canvas } = await both();
    expect(vsix.verdict).not.toBeNull();
    expect(canvas.verdict).toBe(vsix.verdict);
    expect(canvas.verdict).not.toBe('provider-failure');
  });
});
