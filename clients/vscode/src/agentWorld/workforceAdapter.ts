import type { ProtocolBody } from "@builderforce/agent-world";
import type { LauncherReport } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { AGENT_WORLD_REPORT_SUBJECT } from "../composerCommands/launcherAgents/worldReport";
import { messageOf } from "../shared/messageOf";
import type { AgentWorldHub } from "./agentWorldHub";

/**
 * Adapter: a launched workforce's events -> Protocol v1. The workforce runs in the launcher PAGE; its `agents` plugin maps
 * each event with `agent-world`'s own `mapWorkforceEvent` (the same function the one reducer folds a workforce stream
 * through, so the hub's log and the page's store never disagree) and reports the bodies under
 * `AGENT_WORLD_REPORT_SUBJECT`. This is the host's half: the launcher's `onReport`, feeding the hub. The facts only a workforce
 * has (sources, simulated actions, knowledge, a budget stop) are not protocol events and are not sent.
 */

/** The launcher's `onReport` for the hub: every other report is not ours and is left alone. A malformed one is logged, never swallowed. */
export function workforceReportSink(hub: AgentWorldHub, log: (line: string) => void): (report: LauncherReport) => void {
  return (report) => {
    if (report.kind !== "diagnostics" || report.subject !== AGENT_WORLD_REPORT_SUBJECT) return;
    try {
      const bodies: unknown = JSON.parse(report.text ?? "");
      if (!Array.isArray(bodies) || !bodies.every((body) => typeof (body as { type?: unknown })?.type === "string")) throw new Error("not a list of protocol events");
      hub.emit(bodies as ProtocolBody[]);
    } catch (error) {
      log(`[agent world] a workforce report could not be read: ${messageOf(error)}`);
    }
  };
}
