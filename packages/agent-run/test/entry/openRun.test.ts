/** openRun — the one entry: refuses a missing entryPoint, folds the route in, and composes a surface's ports into the modules. */
import { describe, expect, it, vi } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, routeRun, workFinishPorts, type CloseOutPort, type ModelCompletion, type RunEvent, type RunOutcomeRow, type RunPorts, type WorkEvidence } from "../../src/index.js";
import { routedPolicy } from "../../src/openRun.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const HOLD = "Epic #6902 is still in_progress: continue executing.";

function harness(script: ModelCompletion[], closed = true): { ports: RunPorts; events: RunEvent[] } {
  let n = 0;
  const events: RunEvent[] = [];
  const ports: RunPorts = {
    model: { complete: async () => script[n++] ?? { content: "done" } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (e) => { events.push(e); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed,
      verbatimText: true,
      schemas: () => schemas(["write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: { ok: true } }),
    },
  };
  return { ports, events };
}

const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const WRITE_THEN_FINISH = (): ModelCompletion[] => [
  call("e1", "write_file", { path: "src/a.ts", content: "export const a = 1;" }),
  call("f1", "finish", { summary: "Implemented src/a.ts." }),
  { content: "Implemented src/a.ts." },
];

describe("openRun", () => {
  it("requires executable evidence for a PRD verdict even after a successful source search", async () => {
    const { ports, events } = harness([
      call("search", "search_code", { query: "spawnChild" }),
      { content: "All six contracts pass." },
      { content: "All six contracts pass." },
    ]);
    ports.platform!.schemas = () => schemas(["search_code", "run_command"]);
    const result = await openRun({ task: { ...TEST_TASK, prompt: "Validate the PRD against the checkout." }, policy: TEST_POLICY, ports });
    expect(result).toMatchObject({ kind: "failed", reason: expect.stringContaining("unverified") });
    expect(events).toContainEqual(expect.objectContaining({ kind: "run.spec_validation", completed: 0 }));
  });

  it("carries a background acceptance check across ticks and tells the model the observed failure", async () => {
    const path = "docs/specs/50-prd-one-pipeline.md";
    const { ports, events } = harness([
      call("read", "read_file", { path }),
      call("start", "run_command", { command: "node scripts/check-one-execution.mjs --enforce" }),
      call("poll", "command_status", { id: "job-1" }),
      { content: "The execution guard failed. Other claims are unverified." },
    ]);
    ports.platform!.schemas = () => schemas(["read_file", "run_command", "command_status"]);
    ports.platform!.execute = async (name) => ({
      data: "Trimmed display value",
      observedData: name === "read_file" ? JSON.stringify({ path, content: "# PRD 50" })
        : name === "run_command" ? { ok: true, status: "running", id: "job-1" }
          : { status: "exited", exitCode: 1, id: "job-1" },
    });
    const complete = vi.spyOn(ports.model, "complete");
    const input = { task: { ...TEST_TASK, prompt: String.raw`Run a diagnostic and validate C:\code\agentic\Builderforce.ai\docs\specs\50-prd-one-pipeline.md.` }, policy: TEST_POLICY, ports };
    const tick = await openRun({ ...input, maxSteps: 2 });
    expect(tick.kind).toBe("yielded");
    expect(tick.state.specValidation?.completed).toBeUndefined();
    const result = await openRun({ ...input, resume: JSON.parse(JSON.stringify(tick.state)) });
    expect(result).toMatchObject({ kind: "failed", reason: expect.stringContaining("1 failing acceptance check(s)") });
    expect(JSON.stringify(complete.mock.calls[3]?.[0].messages)).toContain("check-one-execution.mjs --enforce exited 1");
    expect(events).toContainEqual(expect.objectContaining({ kind: "run.spec_validation", completed: 1, failed: 1, pending: 0 }));
  });

  it("keeps declared claims unverified when a different command or working directory passed", async () => {
    const path = "Builderforce.ai/docs/specs/50-prd-one-pipeline.md";
    const { ports, events } = harness([
      call("read", "read_file", { path }),
      call("wrong-dir", "run_command", { command: "pnpm test", cwd: "other" }),
      call("root-guard", "run_command", { command: "node scripts/check-one-execution.mjs --enforce", cwd: "Builderforce.ai" }),
      { content: "Everything validated." },
      { content: "The package tests remain unverified." },
    ]);
    ports.platform!.schemas = () => schemas(["read_file", "run_command"]);
    const content = [
      "# PRD 50", "```builderforce-acceptance",
      JSON.stringify([
        { command: "pnpm test", cwd: "api" },
        { command: "node scripts/check-one-execution.mjs --enforce", cwd: "." },
      ]), "```",
    ].join("\n");
    ports.platform!.execute = async (name) => ({ data: name === "read_file" ? { path, content } : { ok: true, exitCode: 0 } });
    const result = await openRun({ task: { ...TEST_TASK, prompt: "Validate 50-prd-one-pipeline.md." }, policy: TEST_POLICY, ports });
    expect(result).toMatchObject({ kind: "failed", reason: expect.stringContaining("1 declared acceptance check(s)") });
    expect(events).toContainEqual(expect.objectContaining({ kind: "run.spec_validation", completed: 2, unverified: 1 }));
  });

  it("lets a politely phrased validation finish every declared check beyond the question budget", async () => {
    const path = "docs/specs/50-prd-one-pipeline.md";
    const checks = Array.from({ length: 7 }, (_, index) => ({ command: `pnpm test:case-${index}`, cwd: "api" }));
    const { ports, events } = harness([
      call("read", "read_file", { path }),
      ...checks.map((check, index) => call(`check-${index}`, "run_command", check)),
      { content: "All seven named checks passed." },
    ]);
    ports.platform!.schemas = () => schemas(["read_file", "run_command"]);
    ports.platform!.execute = async (name) => ({
      data: name === "read_file"
        ? { path, content: ["# PRD 50", "```builderforce-acceptance", JSON.stringify(checks), "```"].join("\n") }
        : { ok: true, exitCode: 0 },
    });
    const result = await openRun({ task: { ...TEST_TASK, prompt: `Can you validate ${path}?` }, policy: TEST_POLICY, ports });
    expect(result.kind).toBe("finished");
    expect(events).toContainEqual(expect.objectContaining({ kind: "run.spec_validation", completed: 7, failed: 0, incomplete: false }));
  });

  it("gives questions a final answer turn after six tool rounds even with progress levers off", async () => {
    const { ports } = harness([
      ...Array.from({ length: 6 }, (_, i) => call(`read-${i}`, i % 2 ? "remember_fact" : "read_file", { path: `src/${i}.ts` })),
      { content: "The handler calls the registry." },
    ]);
    const complete = vi.spyOn(ports.model, "complete");
    const outcome = await openRun({ task: { ...TEST_TASK, prompt: "How does this handler work?" }, policy: TEST_POLICY, ports });
    expect(outcome.kind).toBe("finished");
    expect(complete).toHaveBeenCalledTimes(7);
    expect(complete.mock.calls[6]?.[0].tools ?? []).toEqual([]);
    expect(JSON.stringify(complete.mock.calls[6]?.[0].messages)).toContain("Answer the question now");
  });
  it("holds prose finish for assigned work, reads evidence in a batch, and emits the terminal scorecard", async () => {
    const { ports, events } = harness([{ content: "Done." }, { content: "One checked and one handed off." }]);
    const rows: RunOutcomeRow[] = [];
    ports.events.outcome = (row) => { rows.push(row); };
    const evidence = vi.fn<(ids: readonly string[]) => Promise<readonly WorkEvidence[]>>()
      .mockResolvedValueOnce([{ id: "A", status: "done", detail: "First check passed" }])
      .mockResolvedValueOnce([
        { id: "A", status: "done", detail: "First check passed" },
        { id: "B", status: "in_review", detail: "Review requested" },
      ]);
    const outcome = await openRun({
      task: { ...TEST_TASK, assignedWork: [{ id: "A", criteria: ["First check"] }, { id: "B", criteria: ["Second check"] }] },
      policy: TEST_POLICY, ports, surface: { finish: { workEvidence: evidence } },
    });
    expect(events.find((event) => event.kind === "finish.blocked")).toMatchObject({ reason: "linked_work_open" });
    expect(evidence.mock.calls).toEqual([[["A", "B"]], [["A", "B"]]]);
    expect(outcome.kind).toBe("finished");
    expect(rows).toMatchObject([{ work: { assigned: 2, done: 1, inReview: 1, blocked: 0, open: 0 } }]);
  });

  it("opens with host-settled work visible and keeps it unresolved until host evidence arrives", async () => {
    const { ports } = harness([{ content: "Ready for review." }]);
    const complete = vi.spyOn(ports.model, "complete");
    const assigned = [{ id: "42", criteria: ["Fix the report"] }];
    const outcome = await openRun({
      task: { ...TEST_TASK, assignedWork: assigned }, policy: TEST_POLICY, ports,
      surface: { finish: workFinishPorts({ assigned, settleAfterRun: true }) },
    });
    expect(outcome.kind).toBe("finished");
    expect(outcome.state.work).toEqual(assigned);
    expect(JSON.stringify(complete.mock.calls[0]?.[0].messages)).toContain("Fix the report");
  });

  it("keeps governing instructions ahead of prepared history", async () => {
    const { ports } = harness([{ content: "Done." }]);
    const complete = vi.spyOn(ports.model, "complete");
    const transcript = [{ role: "user" as const, content: "Earlier" }, { role: "assistant" as const, content: "Recorded" }, { role: "user" as const, content: "Now", task: true as const }];
    await openRun({
      task: { ...TEST_TASK, persona: "Host persona", transcript },
      policy: TEST_POLICY, ports,
    });
    expect(complete.mock.calls[0]?.[0].messages.slice(0, 4)).toEqual([
      { role: "system", content: "Host persona" }, ...transcript,
    ]);
  });

  it("settles a closed native run on completed check evidence and drops evidence made stale by an edit", async () => {
    const check = (command: string, id: string) => call(id, "exec", { command });
    for (const [trailing, verdict] of [
      [[], "failed"],
      [[call("write", "write", { path: "src/a.ts" })], undefined],
      [[check("npm run typecheck || exit 0", "masked")], undefined],
    ] as const) {
      const { ports } = harness([
        check("npm run typecheck", "t1"), check("pnpm test", "t2"), ...trailing, { content: "End of the run." },
      ]);
      delete ports.capabilities;
      const execute = vi.fn(async (_name: string, args: Record<string, unknown>) => ({
        data: "tool output",
        ...(args.command ? { meta: { details: { exitCode: args.command === "npm run typecheck" ? 1 : 0 } } } : {}),
      }));
      ports.platform = { ...ports.platform!, schemas: () => schemas(["exec", "write"]), execute };
      const rows: RunOutcomeRow[] = [];
      ports.events.outcome = (row) => { rows.push(row); };
      const outcome = await openRun({
        task: { ...TEST_TASK, prompt: "Report the checks" },
        policy: TEST_POLICY, ports, surface: { verify: { observeNativeChecks: true } },
      });
      // An unclassified shell call may have changed the workspace, so it clears prior proof.
      expect(outcome.kind).toBe("finished");
      expect(execute).toHaveBeenCalledTimes(2 + trailing.length);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.verify).toBe(verdict ?? "not-run");
    }
  });

  it("refuses a prose finish on a failed configured check and records the next passing result", async () => {
    const { ports, events } = harness([
      call("w1", "write_file", { path: "src/a.ts", content: "export const a = 1;" }),
      { content: "The file is updated." },
      { content: "The updated file passes the check." },
    ]);
    const runFor = vi.fn().mockResolvedValueOnce({ exitCode: 1 }).mockResolvedValueOnce({ exitCode: 0 });
    const outcome = await openRun({
      task: TEST_TASK, policy: { ...TEST_POLICY, verify: "declared-checks" }, ports,
      surface: { verify: {
        surface: "on-prem", shell: { runFor },
        sandbox: { read: async () => '{"scripts":{"test":"vitest"}}', list: async () => [] },
      } },
    });
    expect(events).toContainEqual(expect.objectContaining({ kind: "finish.blocked", reason: "verify" }));
    expect(runFor).toHaveBeenCalledTimes(2);
    expect(outcome.kind).toBe("finished");
    expect(outcome.state.telemetry?.verify).toBe("passed");
  });

  it("regression: throws without policy.entryPoint, never defaulting it", async () => {
    const { ports } = harness([]);
    await expect(openRun({ task: TEST_TASK, policy: { ...TEST_POLICY, entryPoint: "" as never }, ports })).rejects.toThrow("openRun: policy.entryPoint is required");
    await expect(openRun({ task: TEST_TASK, policy: { ...TEST_POLICY, entryPoint: undefined as never }, ports })).rejects.toThrow("openRun: policy.entryPoint is required");
  });

  it("composes recorded preflight facts without checking the host or repeating its notices", async () => {
    const { ports, events } = harness([{ content: "done" }]);
    const preflight = vi.fn(() => ({ byoUnresolved: [] }));
    ports.model.preflight = preflight;
    const outcome = await openRun({
      task: TEST_TASK, policy: TEST_POLICY, ports,
      surface: { preflight: { byoUnresolved: ["anthropic:expired"] } },
    });
    expect(outcome.kind).toBe("finished");
    expect(outcome.state.preflight).toBe("degraded:anthropic:expired");
    expect(events.filter((event) => event.kind === "model.preflight")).toEqual([
      { kind: "model.preflight", step: 0, status: "degraded", notices: [] },
    ]);
    expect(preflight).not.toHaveBeenCalled();
  });

  it("a surface's finish.openWork holds the finish until it returns null", async () => {
    const { ports } = harness(WRITE_THEN_FINISH());
    const holds = [HOLD, null];
    const openWork = vi.fn(async () => holds.shift() ?? null);
    const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, surface: { finish: { openWork } } });
    expect(outcome.kind).toBe("finished");
    expect(openWork).toHaveBeenCalled();
  });

  it("regression: a closeOut that throws is traced and never refuses the finish", async () => {
    // An OPEN platform: the shared registry's `finish` tool is what reaches the finish gate (a closed one answers `finish` itself).
    const { ports, events } = harness([call("f1", "finish", { summary: "Implemented src/a.ts." }), { content: "Implemented src/a.ts." }], false);
    const closeOut = vi.fn(async () => { throw new Error("ticket service down"); });
    const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, surface: { closeOut } });
    expect(outcome.kind).toBe("finished");
    expect(closeOut).toHaveBeenCalled();
    const traced = events.find((e) => e.kind === "finish.close_out_error");
    expect(traced).toMatchObject({ kind: "finish.close_out_error", reason: "ticket service down" });
  });

  describe("close-out on every settle", () => {
    it("a finished run closes out once, in finish mode", async () => {
      const { ports } = harness([call("f1", "finish", { summary: "Implemented src/a.ts." }), { content: "Implemented src/a.ts." }], false);
      const closeOut = vi.fn<CloseOutPort>(async () => undefined);
      const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, surface: { closeOut } });
      expect(outcome.kind).toBe("finished");
      expect(closeOut).toHaveBeenCalledTimes(1);
      expect(closeOut.mock.calls[0]?.[1]).toBe("finish");
    });

    it("regression: a failed run that never reached the finish gate closes out once, in settled (upkeep-only) mode", async () => {
      const { ports } = harness([]);
      ports.model = { complete: async () => { throw new Error("provider down"); } };
      const closeOut = vi.fn<CloseOutPort>(async () => undefined);
      const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, surface: { closeOut } });
      expect(outcome.kind).toBe("failed");
      expect(closeOut).toHaveBeenCalledTimes(1);
      expect(closeOut.mock.calls[0]?.[1]).toBe("settled");
    });

    it("a stopped run (user Stop) never closes out", async () => {
      const { ports } = harness([{ content: "done" }]);
      const controller = new AbortController();
      controller.abort();
      const closeOut = vi.fn<CloseOutPort>(async () => undefined);
      const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, signal: controller.signal, surface: { closeOut } });
      expect(outcome).toMatchObject({ kind: "failed", reason: "cancelled" });
      expect(closeOut).not.toHaveBeenCalled();
    });
  });

  it("a route folds its start into the model policy and is traced once after run.started", async () => {
    const { ports, events } = harness([{ content: "done" }]);
    const outcome = await openRun({
      task: TEST_TASK,
      policy: { ...TEST_POLICY, modelStart: { plain: true } },
      ports,
      route: { request: "Rename the helper in utils.ts", routing: { mode: "auto", threshold: 1, quickModel: "fast-coder" } },
    });
    expect(outcome.kind).toBe("finished");
    const kinds = events.map((e) => e.kind);
    expect(kinds.filter((k) => k === "run.routed")).toHaveLength(1);
    expect(kinds.indexOf("run.routed")).toBe(kinds.indexOf("run.started") + 1);
    expect(events.find((e) => e.kind === "run.routed")).toMatchObject({ route: "quick" });
    expect(outcome.state.model.phase).toBe("code");
  });

  it.each([false, true])("a child follows the default full route and cannot dispatch a native spawn tool (host menu %s)", async (hostMenu) => {
    const { ports, events } = harness([call("s1", "sessions_spawn", { task: "nested work" }), { content: "done" }]);
    const execute = vi.fn();
    const complete = vi.spyOn(ports.model, "complete");
    const task = { ...TEST_TASK, dispatch: { source: "subagent" as const, parentRunId: "parent" } };
    const native = schemas(["sessions_spawn", "read_file"]);
    const platform = { ...ports.platform!, schemas: () => native, execute, ...(hostMenu ? { turn: () => ({ tools: native }) } : {}) };
    const outcome = await openRun({ task, policy: TEST_POLICY, ports: { ...ports, platform } });
    expect(outcome.state.pipeline?.route).toBe("full");
    expect(events.find((event) => event.kind === "run.routed")).toMatchObject({ route: "full" });
    expect(complete.mock.calls[0]?.[0].role).toBe("code");
    const advertised = complete.mock.calls[0]?.[0].tools?.map((tool) => tool.function.name);
    expect(advertised).toContain("read_file");
    expect(advertised).not.toContain("sessions_spawn");
    expect(JSON.stringify(outcome.state.messages)).toContain("Only root runs can spawn sub-agents");
    expect(execute).not.toHaveBeenCalled();
  });

  it("uses the shared default when the surface omits routing settings", async () => {
    const { ports, events } = harness([{ content: "done" }]);
    const outcome = await openRun({ task: { ...TEST_TASK, prompt: "Fix the typo in the README heading" }, policy: TEST_POLICY, ports });
    expect(events.find((e) => e.kind === "run.routed")).toMatchObject({ route: "full" });
    expect(outcome.state.pipeline?.route).toBe("full");
  });

  it("keeps the admitted route when resuming with different routing settings", async () => {
    const { ports, events } = harness([call("w1", "write_file", { path: "a.ts", content: "fix" }), { content: "Done." }]);
    const task = { ...TEST_TASK, prompt: "Fix the typo in the README heading" };
    const first = await openRun({ task, policy: TEST_POLICY, ports, maxSteps: 1, route: { request: task.prompt, routing: { mode: "auto" } } });
    expect(first.kind).toBe("yielded");
    expect(first.state.pipeline?.route).toBe("quick");
    const resumed = await openRun({
      task, policy: TEST_POLICY, ports, resume: first.state,
      route: { request: task.prompt, routing: { mode: "always" } },
    });
    expect(resumed.kind).toBe("finished");
    expect(resumed.state.pipeline).toEqual(first.state.pipeline);
    expect(events.filter((event) => event.kind === "run.routed")).toHaveLength(1);
  });

  it("a run whose route is already decided is not routed again, and is traced as the one run.routed", async () => {
    const { ports, events } = harness([{ content: "done" }]);
    const input = { request: "Rename the helper in utils.ts", routing: { mode: "auto" as const, threshold: 1, quickModel: "fast-coder" } };
    const decided = routeRun(input);
    const outcome = await openRun({ task: TEST_TASK, policy: { ...TEST_POLICY, modelStart: { plain: true } }, ports, route: { input: { ...input, routing: { mode: "always" } }, decided } });
    expect(events.filter((e) => e.kind === "run.routed")).toHaveLength(1);
    expect(events.find((e) => e.kind === "run.routed")).toMatchObject({ route: "quick" });
    expect(outcome.state.model.phase).toBe("code");
  });
});

describe("routedPolicy", () => {
  const QUICK = { request: "Rename the helper in utils.ts", routing: { mode: "auto" as const, threshold: 1, quickModel: "fast-coder" } };

  it("regression: a cloud-shaped policy (no `plain`, a delegated role) routed with no pipeline keeps its model policy", () => {
    const cloud = { ...TEST_POLICY, modelStart: { model: "seed", strict: false, delegatedRole: "reviewer" } };
    const request = { request: "Fix the bug", modelStrict: true };
    const out = routedPolicy(cloud, request, routeRun(request));
    expect(out.modelStart).toEqual({ model: "seed", strict: false, delegatedRole: "reviewer" });
    expect(out.modelStart?.plain).toBeUndefined();
  });

  it("regression: a Brain-shaped plain policy + a quick route gets the quick pin and phase, and skips the verify stage", () => {
    const out = routedPolicy({ ...TEST_POLICY, modelStart: { plain: true, model: "picked" } }, QUICK, routeRun(QUICK));
    expect(out.modelStart).toEqual({ plain: true, model: "fast-coder", startPhase: "code", phaseModels: { code: "fast-coder" } });
    expect(out.skipVerifyStage).toBe(true);
  });

  it("regression: a sub-agent on the full route starts in `code` (with or without a prior modelStart); a non-child still starts in `plan`", () => {
    const full = { request: "Implement the billing export end to end", routing: { mode: "always" as const } };
    const decision = routeRun(full);
    const child = { source: "subagent" as const, parentRunId: "parent-1" };
    const root = { source: "chat" as const };
    expect(decision.pipeline?.route).toBe("full");
    expect(routedPolicy({ ...TEST_POLICY, modelStart: { plain: true } }, full, decision, child).modelStart?.startPhase).toBe("code");
    expect(routedPolicy({ ...TEST_POLICY }, full, decision, child).modelOptions?.startPhase).toBe("code");
    expect(routedPolicy({ ...TEST_POLICY, modelStart: { plain: true } }, full, decision, root).modelStart?.startPhase).toBe("plan");
    expect(routedPolicy({ ...TEST_POLICY }, full, decision, root).modelOptions?.startPhase).toBe("plan");
  });

  it("a full route leaves the verify stage on", () => {
    const full = { request: "Rename the helper", routing: { mode: "always" as const } };
    expect(routedPolicy({ ...TEST_POLICY, modelStart: { plain: true } }, full, routeRun(full)).skipVerifyStage).toBeUndefined();
  });
});

it("regression: inline and JSON-resumed runs checkpoint the same turns, route once and grade once", async () => {
  async function run(durable: boolean) {
    const { ports } = harness([call("w", "write_file", { path: "a.ts", content: "ok" }), { content: "Saved a.ts." }]);
    const path: string[] = [];
    const saves: number[] = [];
    ports.events.workflow = m => { if (m.status !== "running") path.push(m.operation ?? m.stage); };
    ports.store.save = state => { saves.push(state.step); };
    const input = { task: TEST_TASK, policy: TEST_POLICY, ports };
    const first = await openRun({ ...input, ...(durable ? { maxSteps: 1 } : {}) });
    expect(first.kind).toBe(durable ? "yielded" : "finished");
    const end = first.kind === "yielded"
      ? await openRun({ ...input, resume: JSON.parse(JSON.stringify(first.state)), maxSteps: 1 })
      : first;
    expect(end.kind).toBe("finished");
    // A terminal text answer ends at the current index. Only a tool step advances it.
    expect(saves).toEqual([1, 1]);
    expect(path.filter(stage => stage === "route")).toHaveLength(1);
    expect(path.filter(stage => stage === "grade")).toHaveLength(1);
    return path;
  }
  const inline = await run(false);
  const durable = await run(true);
  const setup = (path: string[]) => path.filter(stage => stage === "start" || stage === "compose");
  expect(setup(inline)).toEqual(["start", "compose"]);
  expect(setup(durable)).toEqual(["start", "compose", "start", "compose"]);
  // Only the fresh process restores and rebinds after the first checkpoint.
  const resume = inline.indexOf("settle") + 1;
  expect(resume).toBeGreaterThan(0);
  expect(durable).toEqual([...inline.slice(0, resume), "start", "compose", ...inline.slice(resume)]);
});

it("regression: a verified edit survives the JSON checkpoint and settles without another model call", async () => {
  const { ports } = harness([
    call("w", "write_file", { path: "a.ts", content: "ok" }),
    call("check", "run_command", { command: "npm test" }),
  ]);
  const complete = vi.spyOn(ports.model, "complete");
  ports.platform!.schemas = () => schemas(["write_file", "run_command"]);
  ports.platform!.execute = async () => ({ data: { ok: true, exitCode: 0 } });
  const policy = { ...TEST_POLICY, ship: { mode: "leave_uncommitted", source: "project_settings", merge: "never", review: "none" } as const };
  const input = { task: { ...TEST_TASK, prompt: "Fix a.ts, then run npm test." }, policy, ports };
  const tick = await openRun({ ...input, maxSteps: 2 });
  expect(tick.kind).toBe("yielded");
  expect(tick.state.verifiedReply).toContain("npm test");
  const outcome = await openRun({ ...input, resume: JSON.parse(JSON.stringify(tick.state)) });
  expect(outcome).toMatchObject({ kind: "finished", output: expect.stringContaining("npm test") });
  expect(complete).toHaveBeenCalledTimes(2);
});
