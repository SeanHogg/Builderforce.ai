/** The session-agent API in memory, and a host whose work the test drives: what the panel's tests run against. */
import { agentRun, assignment, runStep } from '@/lib/sessionAgents/sessionAgentTestkit';
import type { HostedRun, HostedRunDeps } from '@/lib/sessionAgents/runAgentInRuntime';
import type { SaveSessionAgent, SessionAgent, SessionAgentRunCheck, SessionAgentRunDetail, SessionAgentRunStep } from '@/lib/sessionAgentsApi';

/** One id per run for the whole file: what a tab remembers about a run is kept by its id. */
let lastRunId = 100;

export function createSessionAgentServer() {
  let agents: SessionAgent[] = [];
  let runs: SessionAgentRunDetail[] = [];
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
  let hosting: { id: number; stored: () => void; done: () => void } | null = null;
  const host = ({ brief, onStored }: HostedRunDeps): HostedRun => ({
    hear: async () => undefined,
    over: new Promise<void>((done) => { hosting = { id: brief.runId, stored: onStored, done }; }),
  });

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
      change(id, { status: 'succeeded', finishedAt: now(), models: ['worker'] });
      await runsApi.review('', id);
      stored();
      hosting = null;
      done();
    },
  };
}
