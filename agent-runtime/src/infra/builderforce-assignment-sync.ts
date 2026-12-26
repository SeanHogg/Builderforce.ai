/**
 * What Builderforce.ai says about this host, read on every relay socket open and assignment change
 * (`GET /api/agent-hosts/:id/assignment-context`, answered for the host's own key): its assigned project,
 * and the workspace it belongs to. Written to the project context, and told to the telemetry that is
 * already running, which may post a tenant model's span only to a workspace it knows.
 */

import { loadProjectContext, updateProjectContextFields } from "../builderforce/project-context.js";
import { logDebug } from "../logger.js";
import { normalizeBaseUrl } from "../utils/normalize-base-url.js";
import {
  assignedTenantId,
  buildLocalMachineProfile,
  isSameHost,
  mergeBuilderforceContext,
  type AssignmentContextResponse,
} from "./builderforce-context.js";
import { fetchBuilderforce } from "./builderforce-http.js";
import { telemetryService } from "./workflow-telemetry.js";

export async function syncAssignmentContext(params: {
  baseUrl: string;
  apiKey: string;
  agentNodeId: string;
  workspaceDir: string;
  /** What asked for it, for the log. */
  reason: string;
}): Promise<void> {
  const { baseUrl, apiKey, agentNodeId, workspaceDir, reason } = params;
  try {
    const response = await fetchBuilderforce(
      `${normalizeBaseUrl(baseUrl)}/api/agent-hosts/${agentNodeId}/assignment-context`,
      {
        method: "GET",
        signal: AbortSignal.timeout(10_000),
      },
      apiKey,
    );
    if (!response.ok) {
      logDebug(`[builderforce-relay] assignment-context ${reason} failed: ${response.status}`);
      return;
    }
    const assignmentContext = (await response.json()) as AssignmentContextResponse;
    const tenantId = assignedTenantId(assignmentContext);
    if (tenantId !== undefined) {
      telemetryService.learnWorkspace({ agentNodeId, apiKey }, tenantId);
    }

    const context = await loadProjectContext(workspaceDir);
    if (!context) {
      return;
    }
    const linkedId = context.builderforce?.instanceId;
    if (linkedId && !isSameHost(linkedId, agentNodeId)) {
      logDebug(`[builderforce-relay] assignment-context ${reason} not saved: this workspace is now linked as another host; restart the gateway to run as it`);
      return;
    }

    const machineProfile = buildLocalMachineProfile({
      workspaceDirectory: workspaceDir,
      rootInstallDirectory: process.cwd(),
      gatewayPort: 18789,
      tunnelUrl: process.env.BUILDERFORCE_AGENTS_PUBLIC_TUNNEL_URL,
      tunnelStatus: process.env.BUILDERFORCE_AGENTS_PUBLIC_TUNNEL_URL ? "connected" : "none",
    });

    const builderforce = mergeBuilderforceContext({
      existing: context.builderforce,
      assignmentContext,
      fallback: { instanceId: agentNodeId, url: baseUrl },
      machineProfile,
    });

    await updateProjectContextFields(workspaceDir, { builderforce });
  } catch (err) {
    logDebug(`[builderforce-relay] assignment-context ${reason} failed: ${String(err)}`);
  }
}
