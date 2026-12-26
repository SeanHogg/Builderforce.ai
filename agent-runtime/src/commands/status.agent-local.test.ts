import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveWorkspaceFilePath } from "../agents/workspace.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { getAgentLocalStatuses } from "./status.agent-local.js";

describe("getAgentLocalStatuses", () => {
  let dir: string;
  let cfg: BuilderForceAgentsConfig;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "bf-agent-local-"));
    const store = path.join(dir, "sessions.json");
    await fs.writeFile(
      store,
      JSON.stringify({
        global: { sessionId: "g", updatedAt: 3000 },
        "agent:main:main": { sessionId: "a", updatedAt: 1000 },
      }),
    );
    const bootstrapPath = resolveWorkspaceFilePath(dir, "BOOTSTRAP.md");
    await fs.mkdir(path.dirname(bootstrapPath), { recursive: true });
    await fs.writeFile(bootstrapPath, "");
    cfg = {
      session: { store },
      agents: { list: [{ id: "main", workspace: dir }] },
    } as BuilderForceAgentsConfig;
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("regression: status and status --all ignore shared sessions for both the count and the last activity", async () => {
    const result = await getAgentLocalStatuses(cfg);
    expect(result.totalSessions).toBe(1);
    expect(result.bootstrapPendingCount).toBe(1);
    expect(result.agents[0]?.lastUpdatedAt).toBe(1000);
  });

  it("regression: an agent with only shared sessions shows no activity", async () => {
    await fs.writeFile(
      path.join(dir, "sessions.json"),
      JSON.stringify({
        global: { sessionId: "g", updatedAt: 3000 },
        unknown: { sessionId: "u", updatedAt: 4000 },
      }),
    );
    const result = await getAgentLocalStatuses(cfg);
    expect(result.totalSessions).toBe(0);
    expect(result.agents[0]?.lastUpdatedAt).toBeNull();
    expect(result.agents[0]?.lastActiveAgeMs).toBeNull();
  });
});
