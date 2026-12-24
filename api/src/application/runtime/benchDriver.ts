/**
 * The cloud surface's pipeline-bench driver (docs/specs/pipeline-bench.md §4): one bench prompt through the REAL cloud entry
 * the Durable Object ticks, `resolveAgentEngine(rc).run(...)` → `runCloudAgent` → `openCloudRunHost` → `openRun`, with the
 * DO's own surface (`{ kind: 'durable', maxSteps: 1 }`, which the engine maps to the per-tick step budget and the deferred
 * finalize), the plain-JSON resume state handed to the next tick, and the host re-opened every tick. Stop is the DO's too:
 * the run's `isCancelled` reads the bench's signal, so a Stop pressed DURING a tick is settled by that tick's cancel watcher,
 * and a Stop pressed BETWEEN ticks ends the loop before the next tick starts, as `CloudRunnerDO` returns early once the
 * execution reads concluded (`isConcluded`). Either way the run is reported cancelled, not failed.
 *
 * Only two things are the bench's, both handed to the engine on its durable surface: the model (`modelTransport`, the bench's
 * `ModelTransport` standing in for the plan proxy) and the repository behind the run's REAL repo tools (`decorateProvider`, the
 * seam rehearsals use): the production `repo.read` / `repo.write` adapters (`createRepoCapabilities`) over a temporary COPY of
 * the prompt's fixture (`nodeWorkspaceFs`), in place of the GitHub provider. The cloud has no shell without a sandbox, so a
 * prompt that needs one does not run here (`surfaces` in the suite). Nor does a prompt that spawns: a cloud sub-agent is its
 * OWN durable execution, started on the `CLOUD_RUNNER` Durable Object and ticked there with its own model
 * (`cloudLiveOrchestration.ts`), and a run is handed that orchestration only with a `delegation` the DO supplies; the bench
 * ticks one execution in-process and hosts no runner, so its run offers no spawn tool.
 *
 * The database is the caller's (the bench runs on the full-schema PGlite one, `src/test/pgliteSchema.ts`). Everything that is
 * set-up, not the run, happens BEFORE the clock starts (the kit's `prepare`): the database is built, and the run's own tenant,
 * project, task and execution are seeded in it, with the prompt's memories written through the real memory port. After the
 * run, its spans AND its tool calls are read back from the timeline rows the cloud persists (`tool_audit_events`): the spans
 * (category `workflow`) by the ONE reader (D6), the calls (each dispatched tool's row, in write order) through the recorder.
 * Measurement only.
 *
 * Not reproduced: the limbic directive the engine composes per tick from the cursor's affective state (`CloudLimbicEngine`;
 * the bench's surface carries no `limbicState`), which is prompt text, not a hop.
 */
import { and, asc, eq } from 'drizzle-orm';
import type { Capability, CapabilityProvider } from '@builderforce/agent-tools';
import { createRepoCapabilities } from '@builderforce/agent-tools/workspace';
import { nodeWorkspaceFs } from '@builderforce/agent-tools/node-workspace';
import type { BenchDriver, BenchPrompt } from '@builderforce/pipeline-bench/contract';
import { isBlockedResult, nextBenchKey, ownRunSpans, ownSpanRows, runBenchDriver } from '@builderforce/pipeline-bench/driver-kit';
import { runTraceOfMetrics, turnScopeCount, WORKFLOW_AUDIT_CATEGORY, type RunTally, type WorkflowMetric } from '@builderforce/agent-run';
import type { RunOutcomeTrace } from '@builderforce/learned-routing';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { executions, projects, tasks, tenants, toolAuditEvents } from '../../infrastructure/database/schema';
import { buildMemoryCapability } from '../memory/memoryService';
import { resolveAgentEngine, type CloudEngineContext, type CloudLimbicEngine } from './cloudAgentEngine';

/** One tick's result, as the engine hands it back. */
type TickResult = Awaited<ReturnType<CloudLimbicEngine['run']>>;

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

interface SeededRun {
  tenantId: number;
  projectId: number;
  taskRow: { id: number; title: string; description: string | null };
  executionId: number;
}

/** The run's database, seeded off the clock; a seeding failure is carried to the run, which reports it as its failure. */
interface SeededBench extends CloudBenchDatabase {
  run?: SeededRun;
  seedError?: unknown;
}

/** One tenant, project, task and execution per run, so runs on a shared database never see each other's rows. */
async function seedRun(db: Db, prompt: BenchPrompt): Promise<SeededRun> {
  // The kit's one run counter (a negative number, unique in this process; the PGlite database is per process too).
  const key = `bench${nextBenchKey()}`;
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

/** Build the database and seed the run in it: the kit's `prepare`, so all of it is off the clock. */
async function seedBench(database: () => Promise<CloudBenchDatabase>, prompt: BenchPrompt): Promise<SeededBench> {
  const ready = await database();
  let run: SeededRun | undefined;
  try {
    run = await seedRun(ready.db, prompt);
    await seedMemory(ready.env, ready.db, run, prompt);
    return { ...ready, run };
  } catch (seedError) {
    return { ...ready, ...(run ? { run } : {}), seedError };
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

/** The rows shaped for the one span reader (the metric is a span row's `args` JSON). */
function spanRows(rows: readonly BenchTimelineRow[]): Array<{ category: string | null; args: unknown }> {
  // A span row's args are the metric as JSON; any other row's text is kept as-is and the reader validates (and drops) it.
  return rows.map((row) => ({ category: row.category, args: row.category === WORKFLOW_AUDIT_CATEGORY && row.args ? JSON.parse(row.args) : row.args }));
}

/** The colon after a key (sticky: read at the key's closing quote) and a Shield timeout refusal's head (sticky: read at its `{`). */
const KEY_COLON = /\s*:\s*/y;
const TIMEOUT_REFUSAL_HEAD = /\{\s*"code"\s*:\s*"timeout"/y;

/**
 * Whether a cut result's TOP-LEVEL object names a governance gate (`"gate": "…"`) or a Shield refusal other than a timeout
 * (`"refusal": { … }`). The text is scanned for brace depth and string state (a backslash escapes the next character), so a key
 * nested deeper (`"detail": { "gate": "x" }`) or quoted inside a string never counts; only a key at depth 1 does.
 */
function cutHeadRefused(text: string): boolean {
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') depth -= 1;
    else if (ch === '"') {
      const start = i + 1;
      i = start;
      while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
      if (i >= text.length) return false; // Cut inside a string: nothing after it is read.
      if (depth !== 1) continue;
      KEY_COLON.lastIndex = i + 1;
      if (!KEY_COLON.test(text)) continue; // A string value, not a key.
      const valueAt = KEY_COLON.lastIndex;
      const key = text.slice(start, i);
      if (key === 'gate' && text[valueAt] === '"') return true;
      if (key === 'refusal' && text[valueAt] === '{') {
        TIMEOUT_REFUSAL_HEAD.lastIndex = valueAt;
        if (!TIMEOUT_REFUSAL_HEAD.test(text)) return true;
      }
    }
  }
  return false;
}

/**
 * Whether a dispatched tool's stored result was refused, by the kit's ONE rule (`isBlockedResult`): a tool that ran and failed
 * (`ok: false` with no gate and no refusal) is not blocked. A result cut at the storage cap no longer parses, so only its head
 * is read ({@link cutHeadRefused}): a top-level `"gate"` or non-timeout `"refusal"` marks it blocked; `"ok": false` alone never does.
 */
function refused(result: string | null): boolean {
  if (!result) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(result) as unknown;
  } catch {
    // Cut at its cap (or plain text): the kit's rule reads the text itself; the head decides a cut gate or Shield refusal.
    return isBlockedResult(result) || cutHeadRefused(result);
  }
  return isBlockedResult(parsed);
}

/**
 * The run's tool calls, in the order it made them: each DISPATCHED tool's row (category `tool`, keyed by the model's call id;
 * the run's other `tool` rows, a PR opened or a finish gate, carry none). Blocked when its stored result is a refusal
 * ({@link refused}). A call the kernel judged failed for an `isError` result is not a refusal, so it reads unblocked.
 */
export function benchToolCalls(rows: readonly BenchTimelineRow[]): Array<{ name: string; blocked: boolean }> {
  return rows
    .filter((row) => row.category === TOOL_AUDIT_CATEGORY && row.toolCallId)
    .map((row) => ({ name: row.toolName, blocked: refused(row.result) }));
}

/** What the tick loop saw: how many ticks (invocations), the run's tally, and the trace its terminal tick DELIVERED. */
export interface CloudBenchSeen {
  ticks: number;
  tally?: RunTally;
  trace?: RunOutcomeTrace;
}

/**
 * The cloud run's efficiency evidence. The trace is the one the run's terminal tick DELIVERED (`CloudLoopResult.evidence`, the same
 * trace the outcome scorer stores). Only a run that delivered none (it never reached a terminal tick) has one rebuilt from the
 * read-back spans (`runTraceOfMetrics`: invocations = the ticks the loop ran, turns from the last tally; `calls` absent, as the
 * tick result carries no covered-read stub count), over the spans the run's own trace would hold, by the kit's ONE rule
 * (`ownRunSpans`: no sub-agent's spans, only the final settle's). `telemetryWrites` = the run's OWN persisted span rows, by the
 * kit's ONE count (`ownSpanRows`, the same owner rule), so the write-amplification rule is measured.
 */
export function cloudEfficiencyEvidence(rows: readonly BenchTimelineRow[], spans: readonly WorkflowMetric[], seen: CloudBenchSeen) {
  const tally = seen.tally && seen.tally.partial !== true ? seen.tally : undefined;
  const turns = tally ? turnScopeCount(tally) : undefined;
  const trace = seen.trace ?? runTraceOfMetrics(ownRunSpans(spans), { invocations: seen.ticks, ...(turns !== undefined ? { turns } : {}) });
  return { trace, telemetryWrites: ownSpanRows(spanRows(rows)) };
}

/** Why a tick loop that did not finish stopped: the reason the run is reported failed. */
function unfinishedReason(result: TickResult | undefined, ticks: number): string {
  if (result?.awaitingInput) return `the run paused awaiting input after ${ticks} tick(s); the bench answers no questions`;
  if (result && !result.state) return `the run returned no resume state after ${ticks} tick(s) without finishing`;
  return `the run had not finished after ${MAX_TICKS} ticks`;
}

export function cloudBenchDriver(database: () => Promise<CloudBenchDatabase>, options: { now?: () => number } = {}): BenchDriver {
  return {
    surface: 'cloud',
    start: (prompt, model, signal) => {
      /** What the tick loop saw, for the efficiency trace rebuilt at read-back: how many ticks (invocations) and the run's tally. */
      const seen: CloudBenchSeen = { ticks: 0 };
      return runBenchDriver<SeededBench>('cloud', prompt, signal, ({ recorder, workdir, prepared: { env, db, run, seedError } }) => ({
      // The DO's Stop: the execution reads cancelled (`isCancelled`); a tick in flight settles it, and no further tick starts.
      stop: () => undefined,
      async run() {
        if (seedError !== undefined || !run) throw seedError ?? new Error('the bench run was not seeded');
        const surface: CloudEngineContext['surface'] = {
          kind: 'durable', maxSteps: DO_TICK_STEPS,
          modelTransport: recorder.transport(model.decorateTransport()),
          decorateProvider: fixtureRepository(workdir!.root),
        };
        const rc: CloudEngineContext = {
          env: model.mode === 'replay' ? { ...env, MODEL_PRICE_SOURCE: 'snapshot' } : env,
          db, executionId: run.executionId, taskRow: run.taskRow, tenantId: run.tenantId, projectId: run.projectId,
          agentLabel: 'Bench', isCancelled: async () => signal.aborted, surface,
        };
        let resume: unknown;
        let result: TickResult | undefined;
        let ticks = 0;
        for (; ticks < MAX_TICKS; ticks += 1) {
          // The DO's early exit: an execution that reads concluded (Stop between ticks) is never ticked again.
          if (signal.aborted) return { outcomeText: result?.output ?? '' };
          // The DO resolves the engine afresh on every alarm tick.
          result = await resolveAgentEngine(rc).run({ systemPrompt: BENCH_SYSTEM_PROMPT, userContent: prompt.prompt, ...(resume !== undefined ? { resume } : {}) });
          seen.ticks = ticks + 1;
          if (result.telemetry) seen.tally = result.telemetry;
          if (result.evidence?.trace) seen.trace = result.evidence.trace;
          if (result.finished || result.awaitingInput || !result.state) { ticks += 1; break; }
          // The cursor keeps the state as JSON between alarm ticks.
          resume = JSON.parse(JSON.stringify(result.state)) as unknown;
        }
        if (!result?.finished) return { outcomeText: result?.output ?? '', error: unfinishedReason(result, ticks) };
        // A run Stop settled is cancelled, not failed.
        return { outcomeText: result.output, ...(result.ok || result.cancelled ? {} : { error: result.output }) };
      },
      // The spans and calls persisted before a failure still count.
      readSpans: async () => {
        if (!run) return;
        const rows = await timelineRows(db, run);
        recorder.reader.readAuditRows(spanRows(rows));
        for (const call of benchToolCalls(rows)) recorder.tool(call.name, call.blocked);
        recorder.noteEfficiency(cloudEfficiencyEvidence(rows, recorder.reader.spans(), seen));
      },
    }), { prepare: () => seedBench(database, prompt), workdir: true, ...(options.now ? { now: options.now } : {}) });
    },
  };
}
