import type { Command } from "commander";
import { createGatewayCaller, type GatewayCallerOpts } from "./gateway-caller.js";

/** What the commands using `addGatewayClientOptions` parse; they have no `--password` option. */
export type GatewayRpcOpts = Omit<GatewayCallerOpts, "password">;

export function addGatewayClientOptions(cmd: Command) {
  return cmd
    .option("--url <url>", "Gateway WebSocket URL (defaults to gateway.remote.url when configured)")
    .option("--token <token>", "Gateway token (if required)")
    .option("--timeout <ms>", "Timeout in ms", "30000")
    .option("--expect-final", "Wait for final response (agent)", false);
}

export const callGatewayFromCli = createGatewayCaller("Gateway");
