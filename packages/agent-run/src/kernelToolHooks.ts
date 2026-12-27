/**
 * The kernel's tool-call hooks: what runs when the model's calls of a turn arrive (`beforeToolCalls`) and before each one dispatches
 * (`beforeDispatch`). Split out of `kernelHooks.ts`, which keeps the turn hooks. Every decision belongs to a policy module; this file
 * only orders the calls and applies what they return. It never branches on `RunPolicy.entryPoint`.
 *
 * The surface's tool extension hears the turn's calls here (`ToolExtension.requested` / `dispatching` / `settled`): `requested` once,
 * with the batch in DISPATCH order (writer spawns before review spawns), and `settled` exactly once per step on every path that ends
 * it - the calls ran, a call was refused or skipped, the turn stopped before dispatch, a Stop cut the batch, or the run failed.
 */

import { improvementWriteBlock } from "./policy/verify/improvement.js";
import type { LoopDispatchResult, LoopHooks, ParsedToolCall } from "@builderforce/agent-loop";
import { isReviewRole, requiredDelegationRole, resolveToolAlias, roleMayEdit, SPAWN_AGENTS_TOOL, spawnAgentTool } from "@builderforce/agent-tools";

import { RUN_CANCELLED_REASON, type RunMessage } from "./contract.js";
import { ASK_TOOLS, asLoopControl } from "./kernelHelpers.js";
import { menuIndex } from "./kernelMenu.js";
import type { KernelRun } from "./kernelHooks.js";
import type { steeringTakers } from "./kernelSteering.js";
import { emit, toPolicyCall } from "./runContext.js";
import { ownsCall } from "./runTurn.js";
import type { PolicyContext } from "./policy/index.js";
import { blocksChildSpawn, CHILD_SPAWN_REFUSAL } from "./policy/subagents/child.js";
import { measureWorkflow, workflowScope } from "./telemetry/workflowMetrics.js";
import { tallyDispatchStarted } from "./telemetry/runTally.js";
import { blockerMessage, INVALID_BLOCKER_TURN, parseRunBlocker, REPORT_BLOCKER_TOOL } from "./policy/guards/forced/blocker.js";

/** What the tool hooks share with the turn hooks of `kernelHooks.ts`. */
export interface ToolHookShared {
  contextAt(step: number, turn: number): PolicyContext;
  takers: Pick<ReturnType<typeof steeringTakers>, "takeSteers" | "takeFollowUps">;
  /** When each call started (the call's measured duration). */
  starts: Map<string, number>;
  /** Results of a covered read: no tool ran. */
  stubs: WeakSet<LoopDispatchResult>;
  /** Results of a call the run parked on a person. */
  held: WeakSet<LoopDispatchResult>;
}

const SPAWN_AGENT = spawnAgentTool.name;

/** The roles of the workstreams a `spawn_agents` call names (raw entries the model wrote; a malformed entry names none). */
const workstreamRoles = (call: ParsedToolCall): Array<ReturnType<typeof requiredDelegationRole>> => {
  const streams = (call.args as { workstreams?: unknown }).workstreams;
  return Array.isArray(streams) ? streams.map((stream) => requiredDelegationRole((stream as { role?: unknown } | null)?.role)) : [];
};

const isSpawn = (call: ParsedToolCall): boolean => !call.malformed && (call.name === SPAWN_AGENT || call.name === SPAWN_AGENTS_TOOL);
/**
 * A spawn that is asked AFTER the writers: a review/verify `spawn_agent`, or a `spawn_agents` fan-out whose workstreams are ALL reviews.
 * A fan-out holding any editing-role workstream (`roleMayEdit`, the shared table) is a writer slot, so it stays ahead of the reviews.
 */
const isReviewSpawn = (call: ParsedToolCall): boolean => {
  if (call.name !== SPAWN_AGENTS_TOOL) return isReviewRole(requiredDelegationRole(call.args.role));
  const roles = workstreamRoles(call);
  return roles.length > 0 && !roles.some((role) => roleMayEdit(role)) && roles.every((role) => isReviewRole(role));
};

/**
 * A review is asked AFTER the writer it reviews: within one batch the `spawn_agent` calls are stably ordered non-review slices first,
 * review/verify slices (`isReviewRole`, the rule the Agent Flow's reviewer mapping reads) last, in the slots the spawns already held.
 * Both spawn tools are ordered: `spawn_agent` CLAIMS a clone writer at `requested` (`claimsEarlyWriter`) which a reviewer waits for, and a
 * `spawn_agents` fan-out holding any editing-role workstream (`roleMayEdit`) starts writers when it dispatches, so it counts as a writer
 * slot too and runs before a review. Nothing is ordered INSIDE a fan-out: its workstreams start side by side. Mutating calls dispatch one after another and the web runs a clone inside its call, so a
 * reviewer listed first would wait for a writer that cannot start until the reviewer returns. The assistant row keeps the model's order; each result row is paired by `tool_call` id, so
 * the provider contract holds. Sorts `calls` IN PLACE - the loop reads the array after `beforeToolCalls`.
 */
export function orderSpawnCalls(calls: ParsedToolCall[]): void {
  const slots = calls.flatMap((call, index) => (isSpawn(call) ? [index] : []));
  if (slots.length < 2) return;
  const spawns = slots.map((slot) => calls[slot] as ParsedToolCall);
  const ordered = [...spawns.filter((call) => !isReviewSpawn(call)), ...spawns.filter(isReviewSpawn)];
  slots.forEach((slot, n) => { calls[slot] = ordered[n] as ParsedToolCall; });
}

type ExtensionHook = "requested" | "dispatching" | "settled";

/** Run one extension hook: a throw is traced and never breaks the turn. */
async function callExtension(run: KernelRun, step: number, hook: ExtensionHook, invoke: (extensions: NonNullable<KernelRun["input"]["ports"]["extensions"]>) => void): Promise<void> {
  const extensions = run.input.ports.extensions;
  if (!extensions) return;
  try {
    invoke(extensions);
  } catch (err) {
    await emit(run.input.ports.events, { kind: "run.extension_hook_failed", step, hook, reason: err instanceof Error ? err.message : String(err) });
  }
}

/**
 * The step's tool calls are over: tell the extension once so it settles every claim the calls made and no running call took. Safe to
 * call on every path (a no-op when nothing was requested), so a stop before dispatch, a Stop mid-batch and a failed run all settle.
 */
export async function settleRequested(run: KernelRun, step: number): Promise<void> {
  const requested = run.requested;
  if (!requested?.length) return;
  run.requested = undefined;
  await callExtension(run, step, "settled", (extensions) => extensions.settled?.(requested));
}

/**
 * One call's claim is over before the step is: the call was answered without dispatching (a governance block, a guard's skip, a
 * refused spawn, a preflight error). The extension settles it now, and it leaves the step's list so `settleRequested` never settles
 * it again - exactly once per call.
 */
export async function settleCall(run: KernelRun, step: number, id: string): Promise<void> {
  const at = run.requested?.findIndex((entry) => entry.id === id) ?? -1;
  if (at < 0) return;
  const [answered] = run.requested!.splice(at, 1);
  await callExtension(run, step, "settled", (extensions) => extensions.settled?.([answered!]));
}

export function toolCallHooks(run: KernelRun, shared: ToolHookShared): Pick<LoopHooks<RunMessage>, "beforeToolCalls" | "beforeDispatch"> {
  const { input, hooks } = run;
  const { ports } = input;
  const { contextAt, takers, starts, stubs, held } = shared;

  /** The turn ended before any call dispatched: the claims its `requested` made are settled with it. */
  const stopBefore = async (step: number, decision: { action: "stop"; ok: boolean; output: string; finished?: boolean }) => {
    await settleRequested(run, step);
    return decision;
  };

  const decisions: Pick<LoopHooks<RunMessage>, "beforeToolCalls" | "beforeDispatch"> = {
    beforeToolCalls: async (ctx, turn, calls) => {
      // A review is asked after the writer it reviews (see `orderSpawnCalls`), BEFORE the surface hears the batch.
      orderSpawnCalls(calls);
      // The surface hears every call of the turn before any is gated or approved (`ToolExtension.requested`).
      const asked = calls.filter((c) => !c.malformed).map((c) => ({ id: c.id, name: c.name, args: c.args }));
      if (asked.length) {
        run.requested = asked.map(({ id, name }) => ({ id, name }));
        await callExtension(run, ctx.step, "requested", (extensions) => extensions.requested?.(asked));
      }
      const menu = run.selection?.tools;
      if (menu && menuIndex(menu).blocker) {
        if (calls.some((call) => ASK_TOOLS.has(call.name) || resolveToolAlias(call.name) === "finish")) {
          return stopBefore(ctx.step, { action: "stop", ok: false, output: INVALID_BLOCKER_TURN });
        }
        const request = calls.find((call) => call.name === REPORT_BLOCKER_TOOL.function.name);
        if (request) {
          const report = calls.length === 1 && !request.malformed ? parseRunBlocker(request.args) : undefined;
          if (!report) return stopBefore(ctx.step, { action: "stop", ok: false, output: INVALID_BLOCKER_TURN });
          const steered = await takers.takeSteers(ctx);
          if (steered === "stop") return stopBefore(ctx.step, { action: "stop", ok: false, output: RUN_CANCELLED_REASON });
          if (steered === "applied" || await takers.takeFollowUps(ctx) || await hooks.finish.liveChildren?.(contextAt(ctx.step, ctx.stepInCall))) {
            await settleRequested(run, ctx.step);
            return undefined;
          }
          run.blocker = report;
          return stopBefore(ctx.step, { action: "stop", ok: false, output: blockerMessage(report) });
        }
      }
      // A turn whose calls end the run before any of them dispatches (an addressed reply's `ask_user`).
      const output = ports.extensions?.terminalTurn?.({ content: turn.content ?? "" }, calls.map((c) => ({ name: c.name, args: c.args, malformed: c.malformed })));
      if (output === undefined) return undefined;
      return stopBefore(ctx.step, { action: "stop", ok: true, output, finished: true });
    },

    /** The decision for one call before it dispatches: an answer of its own (`result`), a rewrite, or nothing (dispatch as asked). */
    beforeDispatch: async (call, ctx) => {
      starts.set(call.id, Date.now());
      // Counted at the door, before any gate decides: a refused, held, stubbed or run call is ONE call of the `call` scope, the
      // in-flight one included (an `analyze_run_efficiency` call reading the trace mid-run sees itself and its siblings counted).
      tallyDispatchStarted(run.tally);
      if (call.name === REPORT_BLOCKER_TOOL.function.name) {
        return { result: { data: { ok: false, error: "A blocker report is only accepted on the offered forced change turn while no child work is running." }, isError: true } };
      }
      const menu = run.selection?.tools;
      const offered = menu ? menuIndex(menu) : undefined;
      if (offered?.blocker && !offered.names.has(call.name)) {
        return { result: { data: { ok: false, error: INVALID_BLOCKER_TURN }, isError: true } };
      }
      if (blocksChildSpawn(input.task.dispatch, call.name)) {
        return { result: { data: { ok: false, error: CHILD_SPAWN_REFUSAL }, isError: true } };
      }
      const pctx = contextAt(ctx.step, ctx.stepInCall);
      const pcall = toPolicyCall(call);
      // Governance gates (`RunPolicy.approvalGates`): a block refuses the call, an approval
      // asks the human channel and parks the run on the approver.
      const scope = workflowScope(input, ctx.step);
      const gated = hooks.tools.gate && await measureWorkflow(ports.events, { ...scope, operation: 'governance_check' }, 'dispatch',
        () => hooks.tools.gate!(pctx, pcall), (result) => result ? 'blocked' : 'completed', input.signal);
      if (gated) {
        const refused: LoopDispatchResult = { data: gated.data, isError: true, ...(gated.control ? { control: asLoopControl(gated.control) } : {}) };
        if (gated.control) held.add(refused);
        return { result: refused };
      }
      const missing = improvementWriteBlock(pctx.state, pcall);
      if (missing) return { result: { data: { ok: false, error: missing }, isError: true } };
      // A guard's skip answers the call; one carrying a control parks the run on a person.
      const decision = hooks.guards.beforeDispatch && await measureWorkflow(ports.events, { ...scope, operation: 'guard_check' }, 'dispatch',
        () => hooks.guards.beforeDispatch!(pctx, pcall), (result) => result?.skip ? 'blocked' : 'completed', input.signal);
      if (decision?.skip) {
        const { data, isError, control } = decision.skip;
        const skipped: LoopDispatchResult = { data, isError: isError ?? true, ...(control ? { control: asLoopControl(control) } : {}) };
        if (control) held.add(skipped);
        return { result: skipped };
      }
      // A run about to ASK while the sub-agents it was asked for are undone is told to
      // start them instead — the question it would ask is the one the user answered.
      if (ASK_TOOLS.has(call.name)) {
        const note = hooks.subagents.backstop(pctx);
        if (note) return { result: { data: { ok: false, error: note }, isError: true } };
      }
      // A meta tool (tool_search, update_task_state) is the policy's own answer — still a CALL: tallied, traced, observed.
      const meta = hooks.tools.meta?.(pctx, pcall);
      if (meta) return { result: { data: meta.data } };
      // One preflight resolves deferred tools and read coverage, then consults the owning host.
      // A covered read is still the original stub so it bypasses dispatch and tool accounting.
      const platform = ports.platform;
      const native = platform?.preflight && ownsCall(ports, call.name) ? platform : undefined;
      if (hooks.tools.beforeDispatch || native) {
        const pre = await measureWorkflow(ports.events, { ...scope, operation: 'platform_preflight' }, 'dispatch', async () => {
          const covered = hooks.tools.beforeDispatch?.(pctx, pcall);
          if (covered) return { covered };
          return native?.preflight?.({ id: call.id, name: call.name, args: call.args, arguments: call.raw.arguments, malformed: call.malformed }, { step: ctx.step });
        }, (result) => result && 'result' in result && result.result.isError ? 'blocked' : 'completed', input.signal);
        if (pre && "covered" in pre) {
          const stub: LoopDispatchResult = { data: pre.covered.data };
          stubs.add(stub);
          run.cache.served(ctx.step);
          return { result: stub };
        }
        if (pre && "result" in pre) return { result: { data: pre.result.data, ...(pre.result.isError ? { isError: true } : {}) } };
        if (pre && "rewrite" in pre) {
          const { name, args } = pre.rewrite;
          const rewritten = { ...call, name, args, raw: { ...call.raw, name, arguments: JSON.stringify(args) } };
          await callExtension(run, ctx.step, "dispatching", (extensions) => extensions.dispatching?.({ id: rewritten.id, name, args }));
          return { rewrite: rewritten };
        }
      }
      // The call dispatches now: the surface hears which one (a claim made at `requested` is taken by it, whatever the gates did to the args).
      if (!call.malformed) await callExtension(run, ctx.step, "dispatching", (extensions) => extensions.dispatching?.({ id: call.id, name: call.name, args: call.args }));
      return undefined;
    },
  };

  return {
    ...decisions,
    beforeDispatch: async (call, ctx) => {
      const decision = await decisions.beforeDispatch!(call, ctx);
      // A call this hook answers itself never dispatches: its claim is settled NOW, so a spawn waiting on it (a reviewer queued behind a
      // refused writer) does not wait for the rest of the batch. `settleCall` takes it out of the step's list, so the step's own
      // settlement (`settleRequested`) never settles it a second time.
      if (decision && "result" in decision) {
        // ...except a call HELD for a person: a parked approval ends the invocation, so its claim is settled by the end-of-invocation
        // `settleRequested` like any other (the retried call claims afresh) - never early, and never parked on a ghost list.
        if (!held.has(decision.result)) await settleCall(run, ctx.step, call.id);
      }
      return decision;
    },
  };
}
