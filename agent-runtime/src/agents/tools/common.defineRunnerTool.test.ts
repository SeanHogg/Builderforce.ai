import { Type } from "@sinclair/typebox";
import { describe, expect, it, vi } from "vitest";
import { createBrowserTool } from "./browser-tool.js";
import { createCanvasTool } from "./canvas-tool.js";
import { type AnyAgentTool, defineRunnerTool } from "./common.js";
import { createCronTool } from "./cron-tool.js";
import { createNodesTool } from "./nodes-tool.js";
import { createSessionStatusTool } from "./session-status-tool.js";
import { createSessionsHistoryTool } from "./sessions-history-tool.js";
import { createSessionsListTool } from "./sessions-list-tool.js";
import { createSessionsSendTool } from "./sessions-send-tool.js";
import { createSessionsSpawnTool } from "./sessions-spawn-tool.js";
import { createSubagentsTool } from "./subagents-tool.js";
import { createTtsTool } from "./tts-tool.js";

const schema = Type.Object({ q: Type.String() });

describe("defineRunnerTool", () => {
  it("carries label, name, description, parameters and idempotent through unchanged", () => {
    const tool = defineRunnerTool(
      { label: "Thing", name: "thing", description: "Does a thing.", parameters: schema, idempotent: true },
      vi.fn(),
    );
    expect(tool.label).toBe("Thing");
    expect(tool.name).toBe("thing");
    expect(tool.description).toBe("Does a thing.");
    expect(tool.parameters).toBe(schema);
    expect(tool.idempotent).toBe(true);
  });

  it("carries idempotent only when the spec sets it", () => {
    const tool = defineRunnerTool(
      { label: "Thing", name: "thing", description: "Does a thing.", parameters: schema },
      vi.fn(),
    );
    expect("idempotent" in tool).toBe(false);
  });

  it("calls run(deps, args) and returns its result as-is", async () => {
    const result = { content: [{ type: "text" as const, text: "ok" }], details: { ok: true } };
    const run = vi.fn(async () => result);
    const deps = { agentSessionKey: "main" };
    const tool = defineRunnerTool(
      { label: "Thing", name: "thing", description: "Does a thing.", parameters: schema },
      run,
      deps,
    );

    const returned = await tool.execute("call-1", { q: "x" });

    expect(run).toHaveBeenCalledWith(deps, { q: "x" });
    expect(returned).toBe(result);
  });

  it("passes undefined deps when the factory was given none", async () => {
    const run = vi.fn(async () => ({ content: [], details: {} }));
    const tool = defineRunnerTool(
      { label: "Thing", name: "thing", description: "Does a thing.", parameters: schema },
      run,
    );
    await tool.execute("call-1", { q: "y" });
    expect(run).toHaveBeenCalledWith(undefined, { q: "y" });
  });
});

// The values each factory had at HEAD, before it moved onto defineRunnerTool.
const HEAD_TOOLS: Array<{
  create: () => AnyAgentTool;
  name: string;
  label: string;
  idempotent: boolean | undefined;
}> = [
  { create: () => createCanvasTool(), name: "canvas", label: "Canvas", idempotent: undefined },
  { create: () => createCronTool(), name: "cron", label: "Cron", idempotent: undefined },
  { create: () => createNodesTool(), name: "nodes", label: "Nodes", idempotent: undefined },
  {
    create: () => createSessionStatusTool(),
    name: "session_status",
    label: "Session Status",
    idempotent: undefined,
  },
  {
    create: () => createSessionsHistoryTool(),
    name: "sessions_history",
    label: "Session History",
    idempotent: true,
  },
  { create: () => createSessionsListTool(), name: "sessions_list", label: "Sessions", idempotent: true },
  {
    create: () => createSessionsSendTool(),
    name: "sessions_send",
    label: "Session Send",
    idempotent: undefined,
  },
  {
    create: () => createSessionsSpawnTool(),
    name: "sessions_spawn",
    label: "Sessions",
    idempotent: undefined,
  },
  { create: () => createSubagentsTool(), name: "subagents", label: "Subagents", idempotent: undefined },
  { create: () => createTtsTool(), name: "tts", label: "TTS", idempotent: undefined },
  { create: () => createBrowserTool(), name: "browser", label: "Browser", idempotent: undefined },
];

describe("tool factories on defineRunnerTool", () => {
  it.each(HEAD_TOOLS)(
    "regression: $name keeps its HEAD name, label and idempotent flag",
    ({ create, name, label, idempotent }) => {
      const tool = create();
      expect(tool.name).toBe(name);
      expect(tool.label).toBe(label);
      expect(tool.idempotent).toBe(idempotent);
      expect(typeof tool.execute).toBe("function");
    },
  );
});
