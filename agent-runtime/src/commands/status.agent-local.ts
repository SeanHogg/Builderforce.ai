import { resolveAgentWorkspaceDir } from "../agents/agent-scope.js";
import { resolveWorkspaceFilePath } from "../agents/workspace.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { loadSessionStore, resolveStorePath } from "../config/sessions.js";
import { listAgentsForGateway } from "../gateway/session-utils.js";
import { pathExists } from "../utils.js";

export type AgentLocalStatus = {
  id: string;
  name?: string;
  workspaceDir: string | null;
  bootstrapPending: boolean | null;
  sessionsPath: string;
  sessionsCount: number;
  lastUpdatedAt: number | null;
  lastActiveAgeMs: number | null;
};

const isSharedSessionKey = (key: string) => key === "global" || key === "unknown";

async function readAgentLocalStatus(params: {
  cfg: BuilderForceAgentsConfig;
  agent: { id: string; name?: string };
  now: number;
}): Promise<AgentLocalStatus> {
  const { cfg, agent, now } = params;
  const workspaceDir = (() => {
    try {
      return resolveAgentWorkspaceDir(cfg, agent.id);
    } catch {
      return null;
    }
  })();
  const bootstrapPending =
    workspaceDir != null
      ? await pathExists(resolveWorkspaceFilePath(workspaceDir, "BOOTSTRAP.md"))
      : null;

  const sessionsPath = resolveStorePath(cfg.session?.store, { agentId: agent.id });
  const store = (() => {
    try {
      return loadSessionStore(sessionsPath);
    } catch {
      return {};
    }
  })();
  const agentSessions = Object.entries(store).filter(([key]) => !isSharedSessionKey(key));
  const updatedAt = agentSessions.reduce(
    (max, [, entry]) => Math.max(max, entry?.updatedAt ?? 0),
    0,
  );
  const lastUpdatedAt = updatedAt > 0 ? updatedAt : null;

  return {
    id: agent.id,
    name: agent.name,
    workspaceDir,
    bootstrapPending,
    sessionsPath,
    sessionsCount: agentSessions.length,
    lastUpdatedAt,
    lastActiveAgeMs: lastUpdatedAt ? now - lastUpdatedAt : null,
  };
}

/** The shared "global" and "unknown" sessions count neither as agent sessions nor as agent activity. */
export async function getAgentLocalStatuses(cfg: BuilderForceAgentsConfig): Promise<{
  defaultId: string;
  agents: AgentLocalStatus[];
  totalSessions: number;
  bootstrapPendingCount: number;
}> {
  const agentList = listAgentsForGateway(cfg);
  const now = Date.now();

  const agents = await Promise.all(
    agentList.agents.map((agent) => readAgentLocalStatus({ cfg, agent, now })),
  );

  return {
    defaultId: agentList.defaultId,
    agents,
    totalSessions: agents.reduce((sum, a) => sum + a.sessionsCount, 0),
    bootstrapPendingCount: agents.filter((a) => a.bootstrapPending).length,
  };
}
