import { describe, expect, it, vi } from "vitest";
import { MISSING_ROLE_ERROR } from "@builderforce/agent-tools";
import { subagentToolDef } from "./subagentTool";
import type { ToolDef } from "../tools/fileTools";
import type { ChildControls, ChildRequest } from "../child/childRunContract";

/**
 * Delegation on the MACHINE. A child is an ordinary run with an owner pointer, started
 * in the background: `spawn_agent` resolves WHO does the slice, hands the owner's
 * controls one request, and returns the child's handle at once — the owner keeps working.
 */

const def = (name: string, over: Partial<ToolDef> = {}): ToolDef => ({
  name,
  description: name,
  parameters: { type: "object" },
  mutating: false,
  execute: async () => "{}",
  ...over,
});

/** Controls that record what the owner asked for, and start nothing. */
function fakeControls(over: Partial<ChildControls> = {}): ChildControls & { requests: ChildRequest[] } {
  const requests: ChildRequest[] = [];
  return {
    requests,
    canSpawn: true,
    spawn: vi.fn((req: ChildRequest) => {
      requests.push(req);
      return { ok: true as const, handle: `a${requests.length}`, name: req.asAgent?.name ?? req.persona?.name ?? req.label, label: req.label };
    }),
    message: vi.fn(() => ({ ok: true as const })),
    stop: vi.fn(() => []),
    wait: vi.fn(async () => ({ reports: [], running: [] })),
    runningCommand: vi.fn(() => null),
    ...over,
  };
}

describe("subagentToolDef", () => {
  it("takes its schema from the shared definition and says the child runs in the background", () => {
    const tool = subagentToolDef({ children: fakeControls() });
    expect(tool.name).toBe("spawn_agent");
    expect(tool.description).toContain("IN THE BACKGROUND");
  });

  it("starts the child and returns its handle at once — the owner is not blocked", async () => {
    const children = fakeControls();
    const out = JSON.parse(await subagentToolDef({ children }).execute({ label: "look", task: "find the auth middleware", role: "explore", context: "it is not in src/auth" }, "/repo"));
    expect(out).toMatchObject({ ok: true, handle: "a1", running: true });
    expect(children.requests[0]).toEqual({ label: "look", task: "find the auth middleware", role: "explore", context: "it is not in src/auth" });
  });

  it("refuses an empty brief — the child sees nothing else", async () => {
    const children = fakeControls();
    const out = JSON.parse(await subagentToolDef({ children }).execute({ label: "x", task: "  " }, "/repo"));
    expect(out.ok).toBe(false);
    expect(children.spawn).not.toHaveBeenCalled();
  });

  it("regression: refuses a delegation that names no role instead of running it as code (chat #273)", async () => {
    const children = fakeControls();
    const out = JSON.parse(await subagentToolDef({ children }).execute({ label: "bulk read", task: "Bulk-read open tickets vs roadmap and specs" }, "/repo"));
    expect(out).toEqual({ ok: false, label: "bulk read", error: MISSING_ROLE_ERROR });
    expect(children.spawn).not.toHaveBeenCalled();
  });

  it("refuses a brief that is only a few shell commands — the owner runs them itself (chat #60338)", async () => {
    const children = fakeControls();
    const task = ["Run these and report failures verbatim:", "1. pnpm exec tsc --noEmit", "2. pnpm vitest run src/a.test.ts", "3. pnpm install --frozen-lockfile"].join("\n");
    const out = JSON.parse(await subagentToolDef({ children }).execute({ label: "verify", task, role: "verify" }, "/repo"));
    expect(out.ok).toBe(false);
    expect(out.error).toContain("run these yourself with run_command background:true");
    expect(children.spawn).not.toHaveBeenCalled();
  });

  it("starts a clone — a stray read_only from an older prompt changes nothing", async () => {
    const children = fakeControls();
    const out = JSON.parse(await subagentToolDef({ children }).execute({ label: "fix", task: "fix it", read_only: true, role: "code" }, "/repo"));
    expect(children.requests[0]).toEqual({ label: "fix", task: "fix it", role: "code" });
    expect(out.readOnly).toBeUndefined();
  });

  it("passes a refusal from the controls back to the owner", async () => {
    const children = fakeControls({ spawn: vi.fn(() => ({ ok: false as const, error: "12 sub-agents are already working" })) });
    const out = JSON.parse(await subagentToolDef({ children }).execute({ label: "x", task: "y", role: "explore" }, "/repo"));
    expect(out).toMatchObject({ ok: false, error: "12 sub-agents are already working" });
  });

  describe("as_agent — running a slice in a team agent's persona", () => {
    const ADA = { ref: "agent_12", name: "Ada", brief: "Backend Engineer — owns the auth and billing services." };

    it("resolves the persona and starts the child AS that agent", async () => {
      const personaBrief = vi.fn(async () => ADA);
      const children = fakeControls();
      const out = JSON.parse(await subagentToolDef({ children, personaBrief }).execute({ label: "port the auth middleware", task: "port it", as_agent: "Ada", role: "explore" }, "/repo"));
      expect(personaBrief).toHaveBeenCalledWith("Ada");
      expect(children.requests[0]!.asAgent).toEqual({ ref: "agent_12", name: "Ada" });
      expect(out.name).toBe("Ada");
    });

    it("refuses an agent this workspace does not have, and starts no child", async () => {
      const children = fakeControls();
      const out = JSON.parse(await subagentToolDef({ children, personaBrief: async () => null }).execute({ label: "port it", task: "port it", as_agent: "Nobody", role: "explore" }, "/repo"));
      expect(out.ok).toBe(false);
      expect(out.error).toContain("no agent named 'Nobody' in this workspace");
      expect(out.error).toContain("builtin_chats_list_agents");
      expect(children.spawn).not.toHaveBeenCalled();
    });

    it("refuses when the host cannot name personas at all", async () => {
      const children = fakeControls();
      const out = JSON.parse(await subagentToolDef({ children }).execute({ label: "port it", task: "port it", as_agent: "Ada", role: "explore" }, "/repo"));
      expect(out.ok).toBe(false);
      expect(children.spawn).not.toHaveBeenCalled();
    });

    it("runs a verify slice for an agent with no QA role as an on-demand QA Tester, unattributed", async () => {
      const children = fakeControls();
      const out = JSON.parse(await subagentToolDef({ children, personaBrief: async () => ({ ...ADA, roleKeys: ["developer"] }) })
        .execute({ label: "check it", task: "run the tests and report the output", as_agent: "Ada", role: "verify" }, "/repo"));
      expect(out.ok).toBe(true);
      expect(children.requests[0]!.asAgent).toBeUndefined();
      expect(out.staffing).toContain("on-demand QA Tester");
      expect(out.staffing).toContain("not attributed to Ada");
    });

    it("runs a review slice for an agent with no QA role as an on-demand QA Tester, unattributed", async () => {
      const children = fakeControls();
      const out = JSON.parse(await subagentToolDef({ children, personaBrief: async () => ({ ...ADA, roleKeys: ["developer"] }) })
        .execute({ label: "check it", task: "review the diff", as_agent: "Ada", role: "review" }, "/repo"));
      expect(out.ok).toBe(true);
      expect(children.requests[0]!.asAgent).toBeUndefined();
      expect(out.staffing).toContain("on-demand QA Tester");
      expect(out.staffing).toContain("not attributed to Ada");
    });

    it("staffs a Developer for a code slice nobody fitting was named for, and runs AS them", async () => {
      const children = fakeControls();
      const staffRole = vi.fn(async () => ({ ref: "agent_dev", name: "Developer", brief: "Developer", roleKeys: ["developer"], created: true }));
      const out = JSON.parse(await subagentToolDef({ children, personaBrief: async () => ADA, staffRole }).execute({ label: "port it", task: "port the module", role: "code" }, "/repo"));
      expect(staffRole).toHaveBeenCalledWith("developer", undefined);
      expect(children.requests[0]!.asAgent).toEqual({ ref: "agent_dev", name: "Developer" });
      expect(out.staffing).toContain("hired as developer");
    });

    it("staffs past a named teammate who lacks the role, instead of refusing", async () => {
      const children = fakeControls();
      const staffRole = vi.fn(async () => ({ ref: "agent_bob", name: "Bob", brief: "Bob", roleKeys: ["developer"], created: false }));
      const out = JSON.parse(await subagentToolDef({ children, personaBrief: async () => ({ ...ADA, roleKeys: ["product-manager"] }), staffRole })
        .execute({ label: "port it", task: "port it", as_agent: "Ada", role: "code" }, "/repo"));
      expect(children.requests[0]!.asAgent).toEqual({ ref: "agent_bob", name: "Bob" });
      expect(out.staffing).toContain("Ada does not hold developer");
    });

    it("leaves an ordinary delegation untouched", async () => {
      const personaBrief = vi.fn(async () => ADA);
      const children = fakeControls();
      await subagentToolDef({ children, personaBrief }).execute({ label: "look", task: "find it", role: "explore" }, "/repo");
      expect(personaBrief).not.toHaveBeenCalled();
      expect(children.requests[0]!.asAgent).toBeUndefined();
    });
  });

  describe("AE-G089: the writer is claimed when the spawn is REQUESTED, before approval", () => {
    const TASK = "implement the parser module and add tests for it";
    const claimable = () => {
      const claims: Array<{ done: ReturnType<typeof vi.fn>; bind: ReturnType<typeof vi.fn> }> = [];
      const children = fakeControls({
        claimWriter: vi.fn(() => {
          const claim = { done: vi.fn(), bind: vi.fn() };
          claims.push(claim);
          return claim;
        }),
      });
      return { children, claims };
    };

    it("regression: a writer is claimed on request and the same claim rides the spawn", async () => {
      const { children, claims } = claimable();
      const tool = subagentToolDef({ children });
      const args = { label: "parser", task: TASK, role: "code" };
      tool.onRequested?.(args);
      expect(children.claimWriter).toHaveBeenCalledTimes(1);
      await tool.execute(args, "/repo");
      expect(children.requests[0]!.writerClaim).toBe(claims[0]);
      // Handed to the child: the child's settle ends it, not the tool.
      expect(claims[0]!.done).not.toHaveBeenCalled();
    });

    it("regression: a declined writer settles its claim", () => {
      const { children, claims } = claimable();
      const tool = subagentToolDef({ children });
      const args = { label: "parser", task: TASK, role: "code" };
      tool.onRequested?.(args);
      tool.onAbandoned?.(args);
      expect(claims[0]!.done).toHaveBeenCalledTimes(1);
    });

    it("regression: a writer spawn that is refused after the request settles its claim, so no reviewer waits for it", async () => {
      const { children, claims } = claimable();
      children.spawn = vi.fn(() => ({ ok: false as const, error: "too deep" }));
      const tool = subagentToolDef({ children });
      const args = { label: "parser", task: TASK, role: "code" };
      tool.onRequested?.(args);
      const out = JSON.parse(await tool.execute(args, "/repo"));
      expect(out.ok).toBe(false);
      expect(claims[0]!.done).toHaveBeenCalledTimes(1);
    });

    it("regression: an owner that cannot spawn claims nothing (no flow state is made for a child that will never exist)", () => {
      // `claimWriter` itself answers nothing for an owner that cannot spawn (childRunSpawner), so the tool carries no second `canSpawn` check.
      const claimWriter = vi.fn(() => undefined);
      const children = fakeControls({ canSpawn: false, claimWriter });
      const tool = subagentToolDef({ children });
      tool.onRequested?.({ label: "parser", task: TASK, role: "code" }, "c1");
      tool.onSettled?.(["c1"]);
      expect(claimWriter).toHaveBeenCalledTimes(1);
      expect(claimWriter).toHaveReturnedWith(undefined);
    });

    it("regression: the claim is matched by tool_call id, so arguments a gate rewrote still take it", async () => {
      const { children, claims } = claimable();
      const tool = subagentToolDef({ children });
      tool.onRequested?.({ label: "parser", task: TASK, role: "code" }, "c1");
      tool.onDispatching?.("c1");
      await tool.execute({ label: "parser", task: `${TASK} (with the directive's note)`, role: "code" }, "/repo");
      expect(children.requests[0]!.writerClaim).toBe(claims[0]);
      expect(children.claimWriter).toHaveBeenCalledTimes(1);
    });

    it("regression: a claim whose call the step skipped is settled by `onSettled`; one a child took is not", async () => {
      const { children, claims } = claimable();
      const tool = subagentToolDef({ children });
      tool.onRequested?.({ label: "ran", task: TASK, role: "code" }, "ran");
      tool.onRequested?.({ label: "skipped", task: TASK, role: "code" }, "skipped");
      tool.onDispatching?.("ran");
      await tool.execute({ label: "ran", task: TASK, role: "code" }, "/repo");
      tool.onSettled?.(["ran", "skipped"]);
      expect(claims[0]!.done).not.toHaveBeenCalled();
      expect(claims[1]!.done).toHaveBeenCalledTimes(1);
    });

    it("regression: the claim's place in its batch rides the spawn, so a reviewer waits only for writers ordered before it", async () => {
      const { children } = claimable();
      const tool = subagentToolDef({ children });
      tool.onRequested?.({ label: "look", task: "review the parser module", role: "review" }, "rev");
      tool.onRequested?.({ label: "parser", task: TASK, role: "code" }, "wr");
      tool.onDispatching?.("rev");
      await tool.execute({ label: "look", task: "review the parser module", role: "review" }, "/repo");
      expect(children.requests[0]!.batchOrder).toBe(0);
    });

    it("claims nothing for a read-only role or a named agent", () => {
      const { children } = claimable();
      const tool = subagentToolDef({ children });
      tool.onRequested?.({ label: "look", task: "find the auth middleware", role: "explore" });
      tool.onRequested?.({ label: "port", task: TASK, role: "code", as_agent: "Ada" });
      expect(children.claimWriter).not.toHaveBeenCalled();
    });
  });
});
