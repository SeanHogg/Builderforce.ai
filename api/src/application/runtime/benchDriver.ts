/**
 * The cloud surface's pipeline-bench driver (docs/specs/pipeline-bench.md §4): one bench prompt through the REAL cloud entry,
 * `runCloudAgent` → `openCloudRunHost` → `openRun`, ticked exactly as the Durable Object ticks it (`maxSteps: 1`,
 * `deferFinalize`, the plain-JSON resume state handed to the next tick, the host re-opened every tick). Stop is the DO's too:
 * the run's `isCancelled` reads the bench's signal, so a Stop pressed during a tick is settled by that tick's cancel watcher, and
 * a Stop pressed between ticks ends the loop before the next tick runs a step, as `CloudRunnerDO` returns early from an alarm
 * once the execution reads concluded (`isConcluded`). Either way the run is cancelled, not failed.
 *
 * Only two things are the bench's: the model (`CloudLoopOpts.modelTransport`, the bench's `ModelTransport` standing in for the
 * plan proxy) and the repository behind the run's REAL repo tools (`CloudLoopOpts.decorateProvider`, the seam rehearsals use):
 * the production `repo.read` / `repo.write` adapters (`createRepoCapabilities`) over a temporary COPY of the prompt's fixture
 * (`nodeWorkspaceFs`), in place of the GitHub provider. The cloud has no shell without a sandbox, so a prompt that needs one
 * does not run here (`surfaces` in the suite). Nor does a prompt that spawns: a cloud sub-agent is its OWN durable execution,
 * started on the `CLOUD_RUNNER` Durable Object and ticked there with its own model (`cloudLiveOrchestration.ts`), and a run
 * is handed that orchestration only with a `delegation` the DO supplies; the bench ticks one execution in-process and hosts
 * no runner, so its run offers no spawn tool.
 *
 * The database is the caller's (the bench runs on the full-schema PGlite one, `src/test/pgliteSchema.ts`), built BEFORE the
 * clock starts: each run seeds its own tenant, project, task and execution in it, and the run's spans AND tool calls are read
 * back from the timeline rows the cloud persists (`tool_audit_events`): the spans (category `workflow`) by the ONE reader (D6),
 * the calls (each dispatched tool's row, category `tool`, in write order) through the recorder. Measurement only.
 *
 * Not reproduced: the limbic directive the engine composes per tick (`CloudLimbicEngine`), which is prompt text, not a hop.
 */
import { and, asc, eq } from 'drizzle-orm';
import type { Capability, CapabilityProvider } from '@builderforce/agent-tools';
import { createRepoCapabilities } from '@builderforce/agent-tools/workspace';
import { nodeWorkspaceFs } from '@builderforce/agent-tools/node-workspace';
import type { BenchDriver, BenchPrompt } from '@builderforce/pipeline-bench/contract';
import { runBenchDriver } from '@builderforce/pipeline-bench/driver-kit';
import { WORKFLOW_AUDIT_CATEGORY } from '@builderforce/agent-run';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { executions, projects, tasks, tenants, toolAuditEvents } from '../../infrastructure/database/schema';
import { buildMemoryCapability } from '../memory/memoryService';
import { runCloudAgent } from './cloudAdapter';
import type { CloudEngineContext } from './cloudAgentEngine';
import type { CloudLoopResult } from './cloudRunOpts';
import type { CloudLoopState } from './cloudRunState';

/** What the bench runs the cloud on: a Worker env and the database every env-resolved read must also reach. */
export interface CloudBenchDatabase {
  env: Env;
  db: Db;
}

/** The Durable Object's per-tick step budget (`CloudRunnerDO`: `kind: 'durable', maxSteps: 1`). */
const DO_TICK_STEPS = 1;
/** A run that has not finished after this many ticks is reported as such, never looped on. */
const MAX_TICKS = 200;
const BENCH_SYSTEM_PROMPT = 'You are a coding agent working on the ticket below.';
/** The timeline category of a dispatched tool's row (`cloudAdapterPorts.ts`, `tool.dispatched`). */
const TOOL_AUDIT_CATEGORY = 'tool';

let seeded = 0;

interface SeededRun {
  tenantId: number;
  projectId: number;
  taskRow: { id: number; title: string; description: string | null };
  executionId: number;
}

/** One tenant, project, task and execution per run, so runs on a shared database never see each other's rows. */
async function seedRun(db: Db, prompt: BenchPrompt): Promise<SeededRun> {
  seeded += 1;
  const key = `bench-${Date.now().toString(36)}-${seeded}`;
  const [tenant] = await db.insert(tenants).values({ name: `Bench ${key}`, slug: key }).returning({ id: tenants.id });
  const [project] = await db.insert(projects).values({ tenantId: tenant!.id, key, name: `Bench ${prompt.id}` }).returning({ id: projects.id });
  const title = `Bench: ${prompt.id}`;
  const [task] = await db.insert(tasks).values({ tenantId: tenant!.id, projectId: project!.id, key: `${key}-1`, title, description: prompt.prompt }).returning({ id: tasks.id });
  const [execution] = await db.insert(executions).values({ tenantId: tenant!.id, taskId: task!.id, submittedBy: 'system:pipeline-bench' }).returning({ id: executions.id });
  return { tenantId: tenant!.id, projectId: project!.id, taskRow: { id: task!.id, title, description: prompt.prompt }, executionId: execution!.id };
}

/**
 * The prompt's memories, written through the cloud's REAL memory port (`buildMemoryCapability`, the one `cloudProvider.ts` binds)
 * in the run's own scope, so the run recalls them as it would any durable fact. A refused write is the run's failure.
 */
async function seedMemory(env: Env, db: Db, run: SeededRun, prompt: BenchPrompt): Promise<void> {
  if (!prompt.memory?.length) return;
  const memory = buildMemoryCapability({ db, env, tenantId: run.tenantId, projectId: run.projectId, ticketId: run.taskRow.id, origin: 'cloud-run', executionId: run.executionId });
  for (const fact of prompt.memory) {
    const written = await memory.remember(fact.key, fact.text);
    if (!written.ok) throw new Error(`bench memory "${fact.key}" was not written: ${written.error ?? 'refused'}`);
  }
}

/** The run's real repo tools over the fixture copy: the production adapters, on a workspace file system rooted at `root`. */
function fixtureRepository(root: string): (provider: CapabilityProvider) => CapabilityProvider {
  const { repoRead, repoWrite } = createRepoCapabilities(nodeWorkspaceFs(root));
  return (provider) => ({
    ...provider,
    capabilities: new Set<Capability>([...provider.capabilities, 'repo.read', 'repo.write']),
    repoRead,
    repoWrite,
  });
}

/** One persisted timeline row, as the bench reads it back. */
export interface BenchTimelineRow {
  category: string | null;
  toolName: string;
  toolCallId: string | null;
  args: string | null;
  result: string | null;
}

/** The run's persisted timeline rows, in write order. */
async function timelineRows(db: Db, run: SeededRun): Promise<BenchTimelineRow[]> {
  return db.select({
    category: toolAuditEvents.category, toolName: toolAuditEvents.toolName, toolCallId: toolAuditEvents.toolCallId,
    args: toolAuditEvents.args, result: toolAuditEvents.result,
  }).from(toolAuditEvents)
    .where(and(eq(toolAuditEvents.tenantId, run.tenantId), eq(toolAuditEvents.executionId, run.executionId)))
    .orderBy(asc(toolAuditEvents.id));
}

/** The rows shaped for the one span reader: a span row's args are the metric as JSON; any other row's text is kept as-is and the reader drops it. */
function spanRows(rows: readonly BenchTimelineRow[]): Array<{ category: string | null; args: unknown }> {
  return rows.map((row) => ({ category: row.category, args: row.category === WORKFLOW_AUDIT_CATEGORY && row.args ? JSON.parse(row.args) : row.args }));
}

/** Whether a dispatched tool's stored result is a refusal (`{ "ok": false, … }`). The stored result may be cut at its cap, so then only its head is read. */
function refused(result: string | null): boolean {
  if (!result) return false;
  try {
    const data = JSON.parse(result) as { ok?: unknown } | null;
    return typeof data === 'object' && data !== null && data.ok === false;
  } catch {
    return /^\{\s*"ok"\s*:\s*false\b/.test(result);
  }
}

/**
 * The run's tool calls, in the order it made them: each DISPATCHED tool's row (category `tool`, keyed by the model's call id,
 * `cloudAdapterPorts.ts`; the run's other `tool` rows, a policy block or a finish gate, carry none), blocked when its stored
 * result is a refusal. The cloud run hands the bench no event stream, so its persisted timeline is where the calls are read.
 */
export function benchToolCalls(rows: readonly BenchTimelineRow[]): Array<{ name: string; blocked: boolean }> {
  return rows
    .filter((row) => row.category === TOOL_AUDIT_CATEGORY && row.toolCallId)
    .map((row) => ({ name: row.toolName, blocked: refused(row.result) }));
}

export function cloudBenchDriver(database: () => Promise<CloudBenchDatabase>): BenchDriver {
  return {
    surface: 'cloud',
    start: (prompt, model, signal) => runBenchDriver('cloud', prompt, signal, ({ recorder, workdir, prepared: { env, db } }) => {
      let run: SeededRun | undefined;
      return {
        // The DO's Stop: the execution reads cancelled (`isCancelled`), and the next tick settles it.
        stop: () => undefined,
        async run() {
          run = await seedRun(db, prompt);
          await seedMemory(env, db, run, prompt);
          const rc: CloudEngineContext = {
            env, db, executionId: run.executionId, taskRow: run.taskRow, tenantId: run.tenantId, projectId: run.projectId,
            agentLabel: 'Bench', isCancelled: async () => signal.aborted,
            surface: { kind: 'durable', maxSteps: DO_TICK_STEPS },
          };
          const transport = recorder.transport(model.decorateTransport());
          const decorateProvider = fixtureRepository(workdir!.root);
          let resume: CloudLoopState | undefined;
          let result: CloudLoopResult | undefined;
          for (let tick = 0; tick < MAX_TICKS; tick += 1) {
            // The DO's early return: an alarm tick that finds the execution concluded (`isConcluded`, a Stop pressed between
            // ticks) runs no step. The run is cancelled, not failed.
            if (tick > 0 && signal.aborted) return { outcomeText: result?.output ?? '' };
            result = await runCloudAgent(rc, { model: undefined, systemPrompt: BENCH_SYSTEM_PROMPT, userContent: prompt.prompt }, {
              maxSteps: DO_TICK_STEPS, deferFinalize: true, modelTransport: transport, decorateProvider,
              ...(resume ? { resume } : {}),
            });
            if (result.finished || result.awaitingInput || !result.state) break;
            // The cursor keeps the state as JSON between alarm ticks.
            resume = JSON.parse(JSON.stringify(result.state)) as CloudLoopState;
          }
          if (!result?.finished) return { outcomeText: result?.output ?? '', error: `the run had not finished after ${MAX_TICKS} ticks` };
          // A run Stop settled is cancelled, not failed.
          return { outcomeText: result.output, ...(result.ok || result.cancelled ? {} : { error: result.output }) };
        },
        // The spans and calls persisted before a failure still count.
        readSpans: async () => {
          if (!run) return;
          const rows = await timelineRows(db, run);
          recorder.reader.readAuditRows(spanRows(rows));
          for (const call of benchToolCalls(rows)) recorder.tool(call.name, call.blocked);
        },
      };
    }, { prepare: database, workdir: true }),
  };
}
