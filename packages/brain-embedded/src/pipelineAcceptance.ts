/**
 * pipelineAcceptance — the AE-G001 / MK-50-PIPELINE acceptance check, computed INSIDE the
 * diagnostics capture, so one "Copy diagnostics" paste from a current Web or VSIX build is
 * the evidence. Both surfaces run the one `openRun → runAgent → runAgentLoop` path, so a
 * capture from either proves the shared pipeline.
 *
 * Every verdict is read off data the capture already holds — the client version (build ids
 * are optional extra evidence), the
 * `workflow.metrics` summary, the execution path (route, hops, and each child's lineage —
 * parent, owner, depth — read off the child's own spans, the same on Web, VSIX, Cloud and
 * on-prem) and the sub-agent traces (settle and refusal detail only) — so the prose and the
 * JSON can never disagree about the run they judge.
 *
 * Pure: no clock, no I/O. Check ids, stages and statuses are protocol ids, kept verbatim.
 */

import { CHILD_SPAWN_REFUSAL, workflowDepthOf, workflowOwnerOf, type WorkflowStage, type WorkflowStatus, type WorkflowSummary } from '@builderforce/agent-run';
import type { ChatDiagnosticsData } from './chatDiagnosticsTypes';
import type { ExecutionPathReport, ExecutionPathRun } from './executionPath';
import { childSettlementOf, type SubagentDiagnosticsInput } from './subagentDiagnostics';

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
  /** Each sub-agent's own trace when the surface still holds it. */
  subagents?: readonly SubagentDiagnosticsInput[];
}

/** The `dev` build id an unpackaged client stamps (`chatDiagnostics.ts`). */
const DEV_BUILD_ID = 'dev';
const SETTLEMENT_OF_STATUS: Record<WorkflowStatus, string> = { completed: 'done', failed: 'failed', cancelled: 'stopped', blocked: 'blocked', running: 'running' };

interface AcceptanceContext extends PipelineAcceptanceInput {
  children: AcceptanceChild[];
  agents: ReadonlyMap<string, SubagentDiagnosticsInput>;
}

const statusOf = (run: ExecutionPathRun, stage: WorkflowStage): WorkflowStatus | null => {
  const hop = run.hops.find((h) => h.stage === stage && !h.operation);
  return hop ? (hop.status ?? 'completed') : null;
};

function verificationOf(run: ExecutionPathRun): AcceptanceVerdict {
  const status = statusOf(run, 'finish');
  if (status === null) return 'not_observed';
  if (status === 'completed') return 'pass';
  return status === 'running' ? 'unverified' : 'fail';
}

/**
 * Lineage (owner, depth) comes from the child's own spans on every surface; the sub-agent record, matched by
 * any of its measured run ids, only adds settle and refusal detail (and lineage for captures older than those spans).
 */
function childOf(run: ExecutionPathRun, agent?: SubagentDiagnosticsInput): AcceptanceChild {
  const settled = agent && childSettlementOf(agent);
  const settleStatus = statusOf(run, 'settle');
  return {
    runId: run.runId,
    parentRunId: run.parentRunId ?? null,
    owner: run.owner ?? workflowOwnerOf(agent?.owner) ?? null,
    depth: run.depth ?? workflowDepthOf(agent?.depth) ?? null,
    route: run.executor,
    entryPoint: run.entryPoint,
    verification: verificationOf(run),
    settlement: settleStatus === 'failed' ? 'failed' : settled ?? (settleStatus ? SETTLEMENT_OF_STATUS[settleStatus] : null),
    // A refused spawn is measured too, with status 'failed'.
    spawned: run.children.length > 0 || statusOf(run, 'spawn') === 'completed',
  };
}

function containsRefusal(result: unknown): boolean {
  if (typeof result === 'string') return result.includes(CHILD_SPAWN_REFUSAL);
  if (!result || typeof result !== 'object') return false;
  const { error, message } = result as { error?: unknown; message?: unknown };
  return [error, message].some((text) => typeof text === 'string' && text.includes(CHILD_SPAWN_REFUSAL));
}

const check = (id: PipelineAcceptanceCheckId, verdict: AcceptanceVerdict, evidence: string): AcceptanceCheck => ({ id, verdict, evidence });

/** One reader per check — a new acceptance criterion is a new entry, never a branch in a caller. */
const CHECKS: Record<PipelineAcceptanceCheckId, (c: AcceptanceContext) => AcceptanceCheck> = {
  build: ({ versions }) => {
    const version = versions?.ui?.trim();
    const id = versions?.uiBuildId?.trim();
    const webview = versions?.webviewBuildId?.trim();
    const evidence = `client ${version || 'unknown'}${id ? `+${id}` : ''} · API ${versions?.api ?? 'unknown'}${webview ? ` · webview ${webview}` : ''}`;
    if (id === DEV_BUILD_ID) return check('build', 'fail', `${evidence} · unpackaged (dev) build`);
    if (id && webview && webview !== id) return check('build', 'fail', `${evidence} differs`);
    if (!version) return check('build', 'unverified', `${evidence} · no client version`);
    return check('build', 'pass', evidence);
  },
  route: ({ executionPath }) => {
    if (!executionPath) return check('route', 'not_observed', 'no workflow span measured');
    const { latest } = executionPath;
    const evidence = `${latest.executor} · entry ${latest.entryPoint} · run ${latest.runId || '?'}`;
    const status = statusOf(latest, 'route');
    if (status === null) return check('route', 'unverified', `${evidence} · no route hop`);
    if (status === 'failed') return check('route', 'fail', evidence);
    return check('route', latest.executor?.trim() ? 'pass' : 'unverified', evidence);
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
  child: ({ children, agents, executionPath }) => {
    if (!children.length) return check('child', 'not_observed', 'no sub-agent run');
    const rootId = executionPath?.latest.runId;
    const bad = children.find((c) => c.verification === 'fail' || c.settlement === 'failed');
    if (bad) return check('child', 'fail', `run ${bad.runId} · verification ${bad.verification} · settled ${bad.settlement ?? '?'}`);
    // `childOf` prefers the span's depth, so a row that differs from its matched record means the two disagree.
    const conflict = children.find((c) => { const record = workflowDepthOf(agents.get(c.runId)?.depth); return record !== undefined && c.depth !== null && c.depth !== record; });
    if (conflict) return check('child', 'fail', `run ${conflict.runId} · lineage depth span ${conflict.depth} ≠ record ${agents.get(conflict.runId)?.depth}`);
    const noLineage = children.filter((c) => c.owner === null || c.depth === null).map((c) => c.runId);
    if (noLineage.length) return check('child', 'unverified', `${children.length} child run(s); no lineage (owner/depth) on: ${noLineage.join(', ')}`);
    const good = rootId && children.find((c) => c.parentRunId === rootId && c.route?.trim() && c.verification === 'pass' && c.settlement === 'done');
    if (good) return check('child', 'pass', `run ${good.runId} · parent ${good.parentRunId} · route ${good.route} · owner ${good.owner ?? 'n/a'} · verified · settled done`);
    return check('child', 'unverified', `${children.length} child run(s); none both verified and settled done`);
  },
  nestedSpawn: ({ children, agents, executionPath }) => {
    const spawned = children.find((c) => c.spawned);
    if (spawned) return check('nestedSpawn', 'fail', `child run ${spawned.runId} spawned a run of its own`);
    if (!children.length) return check('nestedSpawn', 'not_observed', 'no sub-agent run');
    const refused = children.find((c) => c.parentRunId === executionPath?.latest.runId &&
      agents.get(c.runId)?.events.some((e) => e.category === 'tool' && e.isError && containsRefusal(e.result)));
    if (refused) return check('nestedSpawn', 'pass', `refusal observed: "${CHILD_SPAWN_REFUSAL}" · run ${refused.runId}`);
    return check('nestedSpawn', 'pass', `structural: ${children.length} child run(s), none spawned`);
  },
};

/** Judge the capture against the pipeline acceptance criteria. Never throws. */
export function pipelineAcceptanceOf(input: PipelineAcceptanceInput): PipelineAcceptance {
  const agents = new Map<string, SubagentDiagnosticsInput>();
  for (const agent of input.subagents ?? []) for (const id of agent.runIds ?? []) agents.set(id, agent);
  const children = (input.executionPath?.latest.children ?? []).map((run) => childOf(run, agents.get(run.runId)));
  const context = { ...input, children, agents };
  const checks = PIPELINE_ACCEPTANCE_CHECKS.map((id) => CHECKS[id](context));
  return {
    schemaVersion: 1,
    surface: input.surface,
    accepted: !input.running && !children.some((c) => c.settlement === 'running') && checks.every((c) => c.verdict === 'pass'),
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
