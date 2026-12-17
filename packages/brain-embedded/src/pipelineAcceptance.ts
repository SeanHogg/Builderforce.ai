/**
 * pipelineAcceptance — the AE-G001 / MK-50-PIPELINE acceptance check, computed INSIDE the
 * diagnostics capture, so one "Copy diagnostics" paste from a current Web or VSIX build is
 * the evidence. Both surfaces run the one `openRun → runAgent → runAgentLoop` path, so a
 * capture from either proves the shared pipeline.
 *
 * Every verdict is read off data the capture already holds — the build ids, the
 * `workflow.metrics` summary, the execution path (route, lineage, hops) and the sub-agent
 * traces — so the prose and the JSON can never disagree about the run they judge.
 *
 * Pure: no clock, no I/O. Check ids, stages and statuses are protocol ids, kept verbatim.
 */

import { CHILD_SPAWN_REFUSAL, type WorkflowStatus, type WorkflowSummary } from '@builderforce/agent-run';
import type { ChatDiagnosticsData } from './chatDiagnosticsTypes';
import type { ExecutionPathReport, ExecutionPathRun } from './executionPath';
import { CHILD_SETTLED_LABEL, type SubagentDiagnosticsInput } from './subagentDiagnostics';

export type AcceptanceVerdict = 'pass' | 'fail' | 'unverified' | 'not_observed';
export const PIPELINE_ACCEPTANCE_CHECKS = ['build', 'route', 'stages', 'child', 'nestedSpawn'] as const;
export type PipelineAcceptanceCheckId = typeof PIPELINE_ACCEPTANCE_CHECKS[number];

export interface AcceptanceCheck { id: PipelineAcceptanceCheckId; verdict: AcceptanceVerdict; evidence: string }

export interface AcceptanceChild {
  runId: string;
  parentRunId: string | null;
  owner: string | null;
  depth: number | null;
  /** The child's executor (`kernel`, `local-agent:<id>`, …). */
  route: string;
  entryPoint: string;
  /** From the child's `finish` hop. */
  verification: AcceptanceVerdict;
  /** `run.child_settled` from the child's own trace, else the `settle` hop's status. */
  settlement: string | null;
  /** The child spawned a run of its own (a `spawn` hop or a grandchild) — the depth rule was broken. */
  spawned: boolean;
}

export interface PipelineAcceptance {
  schemaVersion: 1;
  surface: string;
  /** Every check passes AND the run had finished at capture. */
  accepted: boolean;
  checks: AcceptanceCheck[];
  children: AcceptanceChild[];
}

export interface PipelineAcceptanceInput {
  surface: string;
  running: boolean;
  versions: ChatDiagnosticsData['versions'];
  workflow?: WorkflowSummary;
  executionPath?: ExecutionPathReport;
  /** Each sub-agent's own trace (VSIX); absent where the surface holds none (web). */
  subagents?: readonly SubagentDiagnosticsInput[];
}

/** The `dev` build id an unpackaged client stamps (`chatDiagnostics.ts`). */
const DEV_BUILD_ID = 'dev';
const SETTLEMENT_OF_STATUS: Record<WorkflowStatus, string> = { completed: 'done', failed: 'failed', cancelled: 'stopped', blocked: 'blocked', running: 'running' };

interface AcceptanceContext extends PipelineAcceptanceInput { children: AcceptanceChild[] }

const statusOf = (run: ExecutionPathRun, stage: string): WorkflowStatus | null => {
  const hop = run.hops.find((h) => h.stage === stage);
  return hop ? (hop.status ?? 'completed') : null;
};

function verificationOf(run: ExecutionPathRun): AcceptanceVerdict {
  const status = statusOf(run, 'finish');
  if (status === null) return 'not_observed';
  if (status === 'completed') return 'pass';
  return status === 'running' ? 'unverified' : 'fail';
}

/** Matched by run id when the surface supplies one; otherwise the child is judged from its spans alone. */
function childOf(run: ExecutionPathRun, subagents: readonly SubagentDiagnosticsInput[]): AcceptanceChild {
  const agent = subagents.find((s) => s.runId !== undefined && s.runId === run.runId);
  const settled = agent && [...agent.events].reverse().find((e) => e.category === 'message' && e.label === CHILD_SETTLED_LABEL)?.result;
  const settleStatus = statusOf(run, 'settle');
  return {
    runId: run.runId,
    parentRunId: run.parentRunId ?? null,
    owner: agent?.owner ?? null,
    depth: agent?.depth ?? null,
    route: run.executor,
    entryPoint: run.entryPoint,
    verification: verificationOf(run),
    settlement: typeof settled === 'string' ? settled : settleStatus ? SETTLEMENT_OF_STATUS[settleStatus] : null,
    spawned: run.children.length > 0 || statusOf(run, 'spawn') !== null,
  };
}

const refusalObserved = (subagents: readonly SubagentDiagnosticsInput[]): boolean =>
  subagents.some((s) => s.events.some((e) => e.category === 'tool' && e.isError && JSON.stringify(e.result ?? '').includes(CHILD_SPAWN_REFUSAL)));

const check = (id: PipelineAcceptanceCheckId, verdict: AcceptanceVerdict, evidence: string): AcceptanceCheck => ({ id, verdict, evidence });

/** One reader per check — a new acceptance criterion is a new entry, never a branch in a caller. */
const CHECKS: Record<PipelineAcceptanceCheckId, (c: AcceptanceContext) => AcceptanceCheck> = {
  build: ({ versions }) => {
    const id = versions?.uiBuildId;
    const evidence = `client ${versions?.ui ?? 'unknown'}+${id ?? '?'} · API ${versions?.api ?? 'unknown'}`;
    if (!versions?.ui || !id) return check('build', 'unverified', `${evidence} · no client build id`);
    if (id === DEV_BUILD_ID) return check('build', 'fail', `${evidence} · unpackaged (dev) build`);
    if (versions.webviewBuildId && versions.webviewBuildId !== id) return check('build', 'fail', `${evidence} · webview ${versions.webviewBuildId} differs`);
    return check('build', 'pass', evidence);
  },
  route: ({ executionPath }) => {
    if (!executionPath) return check('route', 'not_observed', 'no workflow span measured');
    const { latest } = executionPath;
    const evidence = `${latest.executor} · entry ${latest.entryPoint} · run ${latest.runId || '?'}`;
    const status = statusOf(latest, 'route');
    if (status === null) return check('route', 'unverified', `${evidence} · no route hop`);
    return check('route', status === 'failed' ? 'fail' : 'pass', evidence);
  },
  stages: ({ workflow, running }) => {
    if (!workflow) return check('stages', 'not_observed', 'no workflow.metrics');
    const missing = workflow.stages.filter((s) => s.status === 'not_observed').map((s) => s.stage);
    const evidence = `${workflow.observedStages}/${workflow.totalStages} observed${missing.length ? ` · not observed: ${missing.join(', ')}` : ''}`;
    const failed = workflow.stages.filter((s) => s.status === 'failed').map((s) => s.stage);
    if (failed.length) return check('stages', 'fail', `${evidence} · failed: ${failed.join(', ')}`);
    const incomplete = workflow.stages.filter((s) => s.status === 'incomplete').map((s) => s.stage);
    if (incomplete.length && !running) return check('stages', 'unverified', `${evidence} · incomplete: ${incomplete.join(', ')}`);
    return check('stages', 'pass', `${evidence}${incomplete.length ? ` · still running: ${incomplete.join(', ')}` : ''}`);
  },
  child: ({ children, executionPath }) => {
    if (!children.length) return check('child', 'not_observed', 'no sub-agent run');
    const rootId = executionPath?.latest.runId;
    const bad = children.find((c) => c.verification === 'fail' || c.settlement === 'failed');
    if (bad) return check('child', 'fail', `run ${bad.runId} · verification ${bad.verification} · settled ${bad.settlement ?? '?'}`);
    const good = children.find((c) => c.parentRunId === rootId && c.route && c.verification === 'pass' && c.settlement === 'done');
    if (good) return check('child', 'pass', `run ${good.runId} · parent ${good.parentRunId} · route ${good.route} · owner ${good.owner ?? 'n/a'} · verified · settled done`);
    return check('child', 'unverified', `${children.length} child run(s); none both verified and settled done`);
  },
  nestedSpawn: ({ children, subagents = [] }) => {
    const spawned = children.find((c) => c.spawned);
    if (spawned) return check('nestedSpawn', 'fail', `child run ${spawned.runId} spawned a run of its own`);
    if (refusalObserved(subagents)) return check('nestedSpawn', 'pass', `refusal observed: "${CHILD_SPAWN_REFUSAL}"`);
    if (!children.length) return check('nestedSpawn', 'not_observed', 'no sub-agent run');
    return check('nestedSpawn', 'pass', `structural: ${children.length} child run(s), none spawned`);
  },
};

/** Judge the capture against the pipeline acceptance criteria. Never throws. */
export function pipelineAcceptanceOf(input: PipelineAcceptanceInput): PipelineAcceptance {
  const children = (input.executionPath?.latest.children ?? []).map((run) => childOf(run, input.subagents ?? []));
  const checks = PIPELINE_ACCEPTANCE_CHECKS.map((id) => CHECKS[id]({ ...input, children }));
  return {
    schemaVersion: 1,
    surface: input.surface,
    accepted: !input.running && checks.every((c) => c.verdict === 'pass'),
    checks,
    children,
  };
}

const cell = (v: unknown): string => String(v ?? '—').replace(/\|/g, '\\|');

/** The `pipeline.acceptance` report section: the verdict, one row per check, one row per child run. */
export function formatPipelineAcceptance(a: PipelineAcceptance): string[] {
  return [
    '', '### `pipeline.acceptance`', '',
    `- Surface: ${a.surface} · accepted: **${a.accepted}**`,
    '',
    '| check | verdict | evidence |',
    '|---|---|---|',
    ...a.checks.map((c) => `| ${c.id} | ${c.verdict} | ${cell(c.evidence)} |`),
    ...(a.children.length
      ? ['', '| child run | parent | owner | depth | route | entry | verification | settlement | spawned |', '|---|---|---|---|---|---|---|---|---|',
        ...a.children.map((c) => `| ${cell(c.runId)} | ${cell(c.parentRunId)} | ${cell(c.owner)} | ${cell(c.depth)} | ${cell(c.route)} | ${cell(c.entryPoint)} | ${c.verification} | ${cell(c.settlement)} | ${c.spawned} |`)]
      : []),
  ];
}
