/** The session-agent API in memory, and a host whose work the test drives: what the panel's tests run against. */
import { agentRun, assignment, runStep } from '@/lib/sessionAgents/sessionAgentTestkit';
import type { HostedRun, HostedRunDeps } from '@/lib/sessionAgents/runAgentInRuntime';
import type { SaveSessionAgent, SessionAgent, SessionAgentRunCheck, SessionAgentRunDetail, SessionAgentRunStep, SessionApproval } from '@/lib/sessionAgentsApi';

/** One id per run for the whole file: what a tab remembers about a run is kept by its id. */
let lastRunId = 100;

export function createSessionAgentServer() {
  let agents: SessionAgent[] = [];
  let runs: SessionAgentRunDetail[] = [];
  const waiting: SessionApproval[] = [];
  const steered: string[] = [];
  /** What the check will say, by the criterion's text. */
  const verdicts = new Map<string, Pick<SessionAgentRunCheck, 'verdict' | 'evidence'>>();
  const now = () => new Date().toISOString();
  const runOf = (id: number) => runs.find((run) => run.id === id)!;
  const change = (id: number, patch: Partial<SessionAgentRunDetail>) => {
    runs = runs.map((run) => (run.id === id ? { ...run, ...patch } : run));
    return runOf(id);
  };
  const addRun = (agentRef: string, patch: Partial<SessionAgentRunDetail> = {}) => {
    const run = agentRun({ id: ++lastRunId, agentRef, agentName: null, startedAt: now(), ...patch });
    runs = [run, ...runs];
    return run;
  };

  const agentsApi = {
    list: async () => [...agents],
    save: async (_session: string, patch: SaveSessionAgent) => {
      const stored = agents.find((agent) => agent.agentRef === patch.agentRef) ?? assignment({ instructions: '' });
      const saved: SessionAgent = { ...stored, ...patch, name: patch.name ?? null, model: patch.model ?? null, updatedAt: now() };
      agents = [...agents.filter((agent) => agent !== stored), saved];
      return saved;
    },
    remove: async (_session: string, agentRef: string) => { agents = agents.filter((agent) => agent.agentRef !== agentRef); },
    approvals: async () => [...waiting],
  };
  const runsApi = {
    list: async () => [...runs],
    get: async (_session: string, id: number) => runOf(id),
    start: async (_session: string, agentRef: string) => {
      const agent = agents.find((other) => other.agentRef === agentRef)!;
      const run = addRun(agentRef, { checks: agent.acceptance.map(({ id, text }) => ({ criterionId: id, text, verdict: 'not_checked' as const, reason: null, evidence: [] })) });
      return { run, brief: { runId: run.id, sessionId: run.sessionId, canvasTool: { path: '/canvas', agent: { id: agentRef, name: agentRef, runId: run.id } } } };
    },
    steer: async (_session: string, _id: number, message: string) => { steered.push(message); return { id: steered.length, message }; },
    cancel: async (_session: string, id: number) => change(id, { status: 'cancelled' }),
    review: async (_session: string, id: number) => change(id, {
      review: { at: now(), model: 'reviewer', problem: null }, checks: runOf(id).checks.map((check) => ({ ...check, ...verdicts.get(check.text) })),
    }),
  };

  /** Stands in for `runAgentInRuntime`: the test says what the agent does. */
  let hosting: { id: number; stored: () => void; unsaved: HostedRunDeps['onUnsaved']; discarded: HostedRunDeps['onDiscarded']; done: () => void } | null = null;
  const host = ({ brief, onStored, onUnsaved, onDiscarded }: HostedRunDeps): HostedRun => ({
    hear: async () => undefined,
    working: () => hosting?.id === brief.runId,
    over: new Promise<void>((done) => { hosting = { id: brief.runId, stored: onStored, unsaved: onUnsaved, discarded: onDiscarded, done }; }),
  });
  /** The run ends, and its work is checked. */
  const end = async (id: number) => {
    change(id, { status: 'succeeded', finishedAt: now(), models: ['worker'] });
    await runsApi.review('', id);
  };

  return {
    agentsApi, runsApi, host, steered, verdicts, addRun,
    agents: () => agents,
    isHosting: () => hosting !== null,
    /** The agent did something. */
    work(step: Partial<SessionAgentRunStep>) {
      const { id, stored } = hosting!;
      change(id, { steps: [...runOf(id).steps, runStep({ id: runOf(id).steps.length + 1, ...step })] });
      stored();
    },
    /** The agent finished, and its work was checked. */
    async finish() {
      const { id, stored, done } = hosting!;
      await end(id);
      stored();
      hosting = null;
      done();
    },
    /** The agent finished, and the API would not store it until `reachable` says so. */
    finishUnsaved(reachable: () => boolean) {
      const { id, unsaved, done } = hosting!;
      unsaved!(async () => { if (!reachable()) return false; await end(id); return true; });
      hosting = null;
      done();
    },
    /** The agent finished, and the API will never store it, for the reason given. */
    finishRefused(reason: Error) {
      const { discarded, done } = hosting!;
      discarded!(reason);
      hosting = null;
      done();
    },
    /** A change of the run waits for a person's answer. */
    ask(run: SessionAgentRunDetail) {
      change(run.id, { waiting: (runOf(run.id).waiting ?? 0) + 1 });
      waiting.push({
        id: `p${waiting.length + 1}`, source: 'canvas', kind: 'approval', actionType: 'canvas.edit', description: 'Change an object', status: 'pending',
        agentRef: run.agentRef, agentName: run.agentName, createdAt: now(), expiresAt: null, executionId: null, taskId: null, projectId: null,
        canvasEdit: { tool: 'canvas.objects.update', args: {}, objectIds: [], creates: false, runId: run.id },
      });
    },
  };
}
