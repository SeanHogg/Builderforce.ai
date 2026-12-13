/**
 * How the launcher page's workforce reaches the host's Agent World hub. The `agents` plugin runs in the PAGE (a browser
 * bundle with a size budget), the hub in the extension host, and the one channel between them is the launch's report
 * (`context.report` -> `createLocalLauncher({ onReport })`). The plugin sends each workforce event's Protocol v1 bodies
 * (`mapWorkforceEvent`, the one mapper) as the `text` of a `diagnostics` report under this subject; the host
 * (`agentWorld/agentWorldSources.ts`) feeds them to the hub. Dependency-free, so the plugin bundle imports it for the constant only.
 */
export const AGENT_WORLD_REPORT_SUBJECT = "agentWorld";
