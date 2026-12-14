/**
 * How the launcher page's workforce reaches the host's Agent World hub. The `agents` plugin runs in the PAGE (a browser
 * bundle with a size budget), the hub in the extension host, and the one channel between them is the launch's report
 * (`context.report` -> `createLocalLauncher({ onReport })`). The plugin sends each workforce event's Protocol v1 bodies
 * (`mapWorkforceEvent`, the one mapper) as the `text` of a `diagnostics` report under this subject; the host
 * (`agentWorld/agentWorldSources.ts`) feeds them to the hub. Dependency-free, so the plugin bundle imports it for the constant only.
 */
export const APPROVAL_INBOX = "launcherApprovalSession";
export const AGENT_WORLD_REPORT_SUBJECT = "agentWorld";

/** A launcher can request the editor's fixed Agent World command. The payload never supplies a command or arguments. */
export const OPEN_AGENT_WORLD_SUBJECT = "agentWorld.open";
export function opensAgentWorld(report: { kind: string; subject?: string; text?: string }): boolean {
  return report.kind === "diagnostics" && report.subject === OPEN_AGENT_WORLD_SUBJECT && report.text === "";
}
